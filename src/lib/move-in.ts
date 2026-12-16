import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyMoveIn, type ConditionItem, type DraftDocument, type EquipmentItem, type HouseFact, type MoveIn } from "./move-in-shared";
import { listingTypeLabel } from "./catalog-shared";

// Reads lease_move_ins rows (staff client, RLS). Missing table = migration 202611240001 not applied.

type Row = Omit<MoveIn, "draft_documents" | "condition_items" | "equipment_items" | "appointment_time"> & {
  draft_documents: unknown; condition_items: unknown; equipment_items: unknown; appointment_time: string | null;
};

function list<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function normalizeMoveIn(row: Row): MoveIn {
  const base = emptyMoveIn(row.lease_contract_id);
  const condition = list<ConditionItem>(row.condition_items);
  const equipment = list<EquipmentItem>(row.equipment_items);
  return {
    ...base,
    ...row,
    draft_documents: list<DraftDocument>(row.draft_documents),
    condition_items: condition.length ? condition : base.condition_items,
    equipment_items: equipment.length ? equipment.map((item) => ({ ...item, qty: Number(item.qty) || 0 })) : base.equipment_items,
    appointment_time: row.appointment_time ? row.appointment_time.slice(0, 5) : null,
    photo_paths: row.photo_paths ?? [],
    // undefined (not []) before migration 202612150002: the house check is then left out.
    house_checks: Array.isArray(row.house_checks) ? row.house_checks : undefined,
    remarks: Array.isArray(row.remarks) ? row.remarks : undefined,
  };
}

export async function loadMoveIns(db: SupabaseClient): Promise<{ moveIns: Map<string, MoveIn>; missingTable: boolean }> {
  const { data, error } = await db.from("lease_move_ins").select("*");
  return { missingTable: Boolean(error), moveIns: new Map(((data ?? []) as Row[]).map((row) => [row.lease_contract_id, normalizeMoveIn(row)])) };
}

export async function loadMoveIn(db: SupabaseClient, leaseId: string): Promise<MoveIn | null> {
  const { data } = await db.from("lease_move_ins").select("*").eq("lease_contract_id", leaseId).maybeSingle();
  return data ? normalizeMoveIn(data as Row) : null;
}

type HouseRow = {
  neighborhood: string; city: string; listing_type: string; listing_type_custom: string | null; capacity: number; price_tnd: number;
  sale_price_tnd: number | null; extra_info?: { label: string; value: string }[] | null;
  landlords: { full_name: string } | null;
  listing_universities: { universities: { short_name: string | null; name: string } | null }[] | null;
  listing_photos: { id: string }[] | null;
};

// What the team checks on site: the « Informations existantes de la maison » and the « Informations complémentaires ».
export async function loadHouseFacts(db: SupabaseClient, listingId: string): Promise<HouseFact[]> {
  const { data } = await db.from("listings")
    .select("*, landlords(full_name), listing_universities(universities(short_name, name)), listing_photos(id)")
    .eq("id", listingId).maybeSingle();
  const house = data as HouseRow | null;
  if (!house) return [];
  const faculties = (house.listing_universities ?? []).map((link) => link.universities?.short_name ?? link.universities?.name ?? "").filter(Boolean);
  const photos = house.listing_photos?.length ?? 0;
  const existing: [string, string, string][] = [
    ["address", "Adresse / localisation", `${house.neighborhood}, ${house.city}`],
    ["type", "Type de logement", listingTypeLabel(house.listing_type, house.listing_type_custom)],
    ["places", "Places", `${house.capacity} place${house.capacity > 1 ? "s" : ""}`],
    ["rent", "Loyer affiché", `${house.sale_price_tnd ?? house.price_tnd} TND / mois`],
    ["landlord", "Client lié", house.landlords?.full_name ?? "Sans client"],
    ["faculties", "Facultés", faculties.length ? faculties.join(", ") : "Aucune"],
    ["photos", "Photos conformes au logement", `${photos} photo${photos > 1 ? "s" : ""} sur la fiche`],
  ];
  const extra = Array.isArray(house.extra_info) ? house.extra_info : [];
  return [
    ...existing.map(([key, label, value]) => ({ key, group: "existing" as const, label, value })),
    ...extra.map((row) => ({ key: `extra:${row.label.toLowerCase()}`, group: "extra" as const, label: row.label, value: row.value })),
  ];
}

// Rental cases with at least one payment verified by the team.
export async function casesWithVerifiedPayment(db: SupabaseClient, caseIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(caseIds.filter(Boolean))];
  if (ids.length === 0) return new Set();
  const { data } = await db.from("payments").select("rental_case_id").in("rental_case_id", ids).eq("status", "reconciled");
  return new Set(((data ?? []) as { rental_case_id: string }[]).map((row) => row.rental_case_id));
}
