import { getSupabaseAdmin } from "@/lib/supabase/admin";

// Options 24 h (Hold) placed by students on houses: who holds which house, until when, and how it ended.
// Read with the service role after the caller's permission check (requireStaff).

export type HoldState = "active" | "urgent" | "expired" | "converted" | "cancelled";

export type HoldItem = {
  id: string; code: string; state: HoldState; status: string; closedReason: string | null; closedNote: string | null; closedBy: string | null;
  listingId: string; listingTitle: string; neighborhood: string | null; price: number | null;
  studentId: string | null; studentName: string; studentPhone: string | null; studentEmail: string | null;
  createdAt: string; expiresAt: string; closedAt: string | null;
  caseId: string | null; caseReference: string | null;
};

type HoldRow = {
  id: string; listing_id: string; student_id: string | null; student_name: string; status: string; created_at: string; expires_at: string;
  closed_at: string | null; closed_reason: string | null; closed_note?: string | null; closed_by_name?: string | null;
  listings: { title: string; neighborhood: string | null; price_tnd: number | null } | null;
};

export const URGENT_MS = 2 * 60 * 60 * 1000;

export function holdCode(id: string) {
  return `OPT-${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

function stateOf(row: HoldRow, now: number): HoldState {
  if (row.status === "active") {
    const left = new Date(row.expires_at).getTime() - now;
    if (left <= 0) return "expired";
    return left < URGENT_MS ? "urgent" : "active";
  }
  if (row.status === "converted" || row.closed_reason === "instant_booking") return "converted";
  if (row.status === "expired") return "expired";
  return "cancelled";
}

export async function loadHolds(): Promise<{ holds: HoldItem[]; error: boolean }> {
  const admin = getSupabaseAdmin();
  // Applies expiries like the student app does on each read (no scheduled job).
  await admin.rpc("holds_settle");

  let result = await admin.from("holds")
    .select("id, listing_id, student_id, student_name, status, created_at, expires_at, closed_at, closed_reason, closed_note, closed_by_name, listings(title, neighborhood, price_tnd)")
    .order("created_at", { ascending: false }).limit(500);
  // Before migration 202611240003 the admin columns do not exist yet.
  if (result.error) {
    result = await admin.from("holds")
      .select("id, listing_id, student_id, student_name, status, created_at, expires_at, closed_at, closed_reason, listings(title, neighborhood, price_tnd)")
      .order("created_at", { ascending: false }).limit(500);
  }
  if (result.error) return { holds: [], error: true };
  const rows = (result.data ?? []) as unknown as HoldRow[];

  const studentIds = [...new Set(rows.map((row) => row.student_id).filter((id): id is string => Boolean(id)))];
  const [profiles, cases] = await Promise.all([
    studentIds.length
      ? admin.from("student_profiles").select("user_id, first_name, last_name, phone_country_code, phone_number, email").in("user_id", studentIds)
      : Promise.resolve({ data: [] }),
    rows.length ? admin.from("rental_cases").select("id, reference, hold_id").in("hold_id", rows.map((row) => row.id)) : Promise.resolve({ data: [] }),
  ]);
  const people = new Map(((profiles.data ?? []) as { user_id: string; first_name: string; last_name: string; phone_country_code: string; phone_number: string; email: string | null }[])
    .map((row) => [row.user_id, { name: `${row.first_name} ${row.last_name}`.trim(), phone: `${row.phone_country_code} ${row.phone_number}`.trim(), email: row.email }]));
  const caseByHold = new Map(((cases.data ?? []) as { id: string; reference: string; hold_id: string }[]).map((row) => [row.hold_id, row]));

  const now = Date.now();
  return {
    error: false,
    holds: rows.map((row) => {
      const person = row.student_id ? people.get(row.student_id) : undefined;
      const rentalCase = caseByHold.get(row.id);
      return {
        id: row.id, code: holdCode(row.id), state: stateOf(row, now), status: row.status, closedReason: row.closed_reason,
        closedNote: row.closed_note ?? null, closedBy: row.closed_by_name ?? null,
        listingId: row.listing_id, listingTitle: row.listings?.title ?? "Maison", neighborhood: row.listings?.neighborhood ?? null,
        price: row.listings?.price_tnd ?? null,
        studentId: row.student_id, studentName: person?.name || row.student_name || "Étudiant", studentPhone: person?.phone || null, studentEmail: person?.email ?? null,
        createdAt: row.created_at, expiresAt: row.expires_at, closedAt: row.closed_at,
        caseId: rentalCase?.id ?? null, caseReference: rentalCase?.reference ?? null,
      };
    }),
  };
}
