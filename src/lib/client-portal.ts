import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { todayInTunis } from "@/lib/calendar";
import { addDays } from "@/lib/calendar-shared";
export { CLIENT_HOUSE_STATES, isClientHouseState, type ClientHouseState } from "@/lib/client-house-shared";
import type { ClientRequestStatus } from "@/lib/client-requests-shared";

// Client portal data. Every query is scoped to the signed-in client's houses (landlord_id),
// checked by requireLandlord() before these functions are called. Uses the service role.

export type ClientHouse = {
  id: string; title: string; neighborhood: string; city: string; status: string;
  price_tnd: number; capacity: number; available_places: number; cover: string | null;
  base_price_tnd?: number; // prix saisi ; price_tnd = prix affiché aux étudiants (+ pourcentage AlmaDwell)
};
export type ClientVisit = {
  id: string; reference: string; status: string; listing_id: string; listing_title: string; student_first_name: string;
  proposed_slots: { date: string; start: string; end: string }[];
  confirmed_date: string | null; slot_start: string; slot_end: string; created_at: string;
};
export type ClientTenant = { id: string; reference: string; student_id: string | null; student_name: string; status: string; listing_id: string; listing_title: string; created_at: string };

export const PENDING_VISIT = ["requested", "slot_confirmation"];
export const TENANT_ACTIVE = ["contract", "move_in"];
export const TENANT_IN_PROGRESS = ["open", "payment_review"];

export const TENANT_STATUS: Record<string, { label: string; tone: string }> = {
  open: { label: "Dossier ouvert", tone: "info" },
  payment_review: { label: "Paiement en vérification", tone: "warning" },
  contract: { label: "Contrat", tone: "success" },
  move_in: { label: "Emménagé", tone: "success" },
  closed: { label: "Terminé", tone: "neutral" },
  cancelled: { label: "Annulé", tone: "danger" },
};

export const LISTING_STATUS: Record<string, { label: string; tone: string }> = {
  published: { label: "En ligne", tone: "success" },
  draft: { label: "Brouillon", tone: "neutral" },
  archived: { label: "Archivée", tone: "neutral" },
  rented: { label: "Louée", tone: "info" },
  unavailable: { label: "Non disponible", tone: "warning" },
};


export async function listClientHouses(landlordId: string): Promise<ClientHouse[]> {
  const { data, error } = await getSupabaseAdmin().from("listings")
    .select("*, listing_photos(url, sort_order)")
    .eq("landlord_id", landlordId).order("title");
  if (error) throw new Error(`listings: ${error.message}`);
  return ((data ?? []) as (Omit<ClientHouse, "cover"> & { listing_photos: { url: string; sort_order: number }[] })[]).map(({ listing_photos, ...house }) => ({
    id: house.id, title: house.title, neighborhood: house.neighborhood, city: house.city, status: house.status,
    price_tnd: house.price_tnd, base_price_tnd: house.base_price_tnd, capacity: house.capacity, available_places: house.available_places,
    cover: [...(listing_photos ?? [])].sort((a, b) => a.sort_order - b.sort_order)[0]?.url ?? null,
  }));
}

async function houseIds(landlordId: string) {
  const { data } = await getSupabaseAdmin().from("listings").select("id, title").eq("landlord_id", landlordId);
  return new Map(((data ?? []) as { id: string; title: string }[]).map((row) => [row.id, row.title]));
}

export async function listClientVisits(landlordId: string): Promise<ClientVisit[]> {
  const titles = await houseIds(landlordId);
  if (titles.size === 0) return [];
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.from("visit_requests")
    .select("id, reference, status, listing_id, student_id, proposed_slots, confirmed_date, slot_start, slot_end, created_at")
    .in("listing_id", [...titles.keys()]).order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error(`visit_requests: ${error.message}`);
  const rows = (data ?? []) as (Omit<ClientVisit, "listing_title" | "student_first_name"> & { student_id: string })[];

  // Only the student's first name is shared with the client.
  const { data: profiles } = rows.length
    ? await admin.from("student_profiles").select("user_id, first_name").in("user_id", [...new Set(rows.map((row) => row.student_id))])
    : { data: [] };
  const names = new Map(((profiles ?? []) as { user_id: string; first_name: string }[]).map((row) => [row.user_id, row.first_name]));

  return rows.map(({ student_id, ...row }) => ({
    ...row,
    listing_title: titles.get(row.listing_id) ?? "Maison",
    student_first_name: names.get(student_id) || "Étudiant",
    proposed_slots: Array.isArray(row.proposed_slots) ? row.proposed_slots : [],
  }));
}

export async function listClientTenants(landlordId: string): Promise<ClientTenant[]> {
  const titles = await houseIds(landlordId);
  if (titles.size === 0) return [];
  const { data, error } = await getSupabaseAdmin().from("rental_cases")
    .select("id, reference, student_id, student_name, status, listing_id, created_at")
    .in("listing_id", [...titles.keys()]).neq("status", "cancelled").order("created_at", { ascending: false });
  if (error) throw new Error(`rental_cases: ${error.message}`);
  return ((data ?? []) as Omit<ClientTenant, "listing_title">[]).map((row) => ({ ...row, listing_title: titles.get(row.listing_id) ?? "Maison" }));
}

export async function countPendingVisits(landlordId: string) {
  const titles = await houseIds(landlordId);
  if (titles.size === 0) return 0;
  const { count } = await getSupabaseAdmin().from("visit_requests").select("id", { count: "exact", head: true })
    .in("listing_id", [...titles.keys()]).in("status", PENDING_VISIT);
  return count ?? 0;
}

// Free = open in the AlmaDwell calendar AND in this client's calendar (calendar_slot_free).
export async function slotFreeness(landlordId: string | null, slots: { date: string; hour: number }[]) {
  const admin = getSupabaseAdmin();
  const results = await Promise.all(slots.map(async (slot) => {
    const { data, error } = await admin.rpc("calendar_slot_free", { p_landlord_id: landlordId, p_day: slot.date, p_hour: slot.hour } as never);
    return [`${slot.date}|${slot.hour}`, !error && data === true] as const;
  }));
  return new Map(results);
}

export function visitWindow() {
  const today = todayInTunis();
  return { today, max: addDays(today, 30) };
}

// ---------------------------------------------------------------------------
// House page (/client/maisons/[id]): every detail of ONE of the client's houses.
// ---------------------------------------------------------------------------

export type ClientHouseDetail = {
  id: string; slug: string; title: string; headline: string; tagline: string; description: string;
  listing_type: string; listing_type_custom: string | null; status: string;
  neighborhood: string; city: string; maps_url: string | null;
  price_tnd: number; base_price_tnd: number | null; sale_price_tnd: number | null; base_sale_price_tnd: number | null;
  gender: string; capacity: number; available_places: number; walk_minutes: number; available_from: string | null;
  verified_onsite: boolean; address_verified: boolean; photos_verified: boolean; landlord_verified: boolean;
  published_at: string | null; updated_at: string | null;
  photos: { url: string; alt: string }[];
  faculties: string[];
  features: { kind: string; name: string; value: string }[];
};

export type ClientHouseRequest = {
  id: string; kind: "change" | "status"; message: string; from_status: string | null; to_status: string | null;
  status: ClientRequestStatus; created_at: string; handled_at: string | null;
  reply: string | null; client_seen_at: string | null; // migration 202612140002 (null before)
};
export type ClientRequest = ClientHouseRequest & { listing_id: string; listing_title: string };

type HouseRow = Omit<ClientHouseDetail, "photos" | "faculties" | "features"> & {
  landlord_id: string;
  listing_photos: { url: string; alt: string | null; sort_order: number }[] | null;
  listing_universities: { universities: { name: string; short_name: string | null } | null }[] | null;
  listing_feature_values: { value: string; listing_features: { kind: string; name: string; sort_order: number } | null }[] | null;
};

// null when the house does not exist or belongs to another client.
export async function getClientHouse(landlordId: string, id: string): Promise<ClientHouseDetail | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await getSupabaseAdmin().from("listings")
    .select("*, listing_photos(url, alt, sort_order), listing_universities(universities(name, short_name)), listing_feature_values(value, listing_features(kind, name, sort_order))")
    .eq("id", id).eq("landlord_id", landlordId).maybeSingle();
  if (error) throw new Error(`listings: ${error.message}`);
  if (!data) return null;
  const { listing_photos, listing_universities, listing_feature_values, ...row } = data as unknown as HouseRow;
  return {
    ...row,
    listing_type_custom: row.listing_type_custom ?? null,
    base_price_tnd: row.base_price_tnd ?? null,
    base_sale_price_tnd: row.base_sale_price_tnd ?? null,
    photos: [...(listing_photos ?? [])].sort((a, b) => a.sort_order - b.sort_order).map((photo) => ({ url: photo.url, alt: photo.alt ?? row.title })),
    faculties: (listing_universities ?? []).map((item) => item.universities?.name).filter((name): name is string => Boolean(name)),
    features: (listing_feature_values ?? [])
      .filter((item) => item.listing_features)
      .sort((a, b) => (a.listing_features!.sort_order - b.listing_features!.sort_order) || a.listing_features!.name.localeCompare(b.listing_features!.name))
      .map((item) => ({ kind: item.listing_features!.kind, name: item.listing_features!.name, value: item.value })),
  };
}

type RequestRow = Omit<ClientHouseRequest, "reply" | "client_seen_at"> & { reply?: string | null; client_seen_at?: string | null; listing_id: string; listings?: { title: string } | null };
const toRequest = ({ listings, ...row }: RequestRow): ClientRequest => ({
  ...row, reply: row.reply ?? null, client_seen_at: row.client_seen_at ?? null, listing_title: listings?.title ?? "Maison",
});

// The client's messages and state changes for one house; [] before migration 202612070001.
// select("*"): the reply columns only exist after migration 202612140002.
export async function listClientHouseRequests(landlordId: string, listingId: string): Promise<ClientHouseRequest[]> {
  const { data, error } = await getSupabaseAdmin().from("listing_change_requests")
    .select("*").eq("landlord_id", landlordId).eq("listing_id", listingId).order("created_at", { ascending: false }).limit(20);
  return error ? [] : ((data ?? []) as RequestRow[]).map(toRequest);
}

// Every request of the client, all houses (page « Mes demandes »).
export async function listClientRequests(landlordId: string): Promise<ClientRequest[]> {
  const { data, error } = await getSupabaseAdmin().from("listing_change_requests")
    .select("*, listings(title)").eq("landlord_id", landlordId).order("created_at", { ascending: false }).limit(200);
  return error ? [] : ((data ?? []) as unknown as RequestRow[]).map(toRequest);
}

// Team answers (traitée / refusée) the client has not opened yet; 0 before migration 202612140002.
export async function countUnseenReplies(landlordId: string) {
  const { count, error } = await getSupabaseAdmin().from("listing_change_requests").select("id", { count: "exact", head: true })
    .eq("landlord_id", landlordId).neq("status", "open").is("client_seen_at", null);
  return error ? 0 : count ?? 0;
}

export async function markRepliesSeen(landlordId: string) {
  await getSupabaseAdmin().from("listing_change_requests").update({ client_seen_at: new Date().toISOString() } as never)
    .eq("landlord_id", landlordId).neq("status", "open").is("client_seen_at", null);
}
