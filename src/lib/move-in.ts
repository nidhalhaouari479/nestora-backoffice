import type { SupabaseClient } from "@supabase/supabase-js";
import { emptyMoveIn, type ConditionItem, type DraftDocument, type EquipmentItem, type MoveIn } from "./move-in-shared";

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

// Rental cases with at least one payment verified by the team.
export async function casesWithVerifiedPayment(db: SupabaseClient, caseIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(caseIds.filter(Boolean))];
  if (ids.length === 0) return new Set();
  const { data } = await db.from("payments").select("rental_case_id").in("rental_case_id", ids).eq("status", "reconciled");
  return new Set(((data ?? []) as { rental_case_id: string }[]).map((row) => row.rental_case_id));
}
