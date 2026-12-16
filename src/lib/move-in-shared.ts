// Contrat & emménagement: one appointment per student lease to sign the contract, inspect the
// home, check the inventory and hand over the keys. Shared by the server and the forms.

export const CONDITION_VALUES = ["Conforme", "À signaler"] as const;
export const EQUIPMENT_VALUES = ["Bon état", "Usure normale", "À signaler"] as const;
export const FLAGGED = "À signaler";

export type ConditionItem = { label: string; value: string; note: string };
export type EquipmentItem = { label: string; qty: number; condition: string; note: string };
export type DraftDocument = { path: string; name: string; at: string };
// House information checked on site (migration 202612150002): the house sheet + its « Informations complémentaires ».
export type HouseFact = { key: string; group: "existing" | "extra"; label: string; value: string };
export type HouseCheck = { key: string; label: string; value: string; checked: boolean };
export type Remark = { label: string; value: string };
export const REMARK_LIMITS = { rows: 30, label: 60, value: 300 } as const;

export type MoveIn = {
  lease_contract_id: string;
  draft_documents: DraftDocument[];
  doc_ready: boolean;
  payment_verified: boolean;
  appointment_date: string | null;
  appointment_time: string | null;
  first_proposed_date: string | null;
  staff_id: string | null;
  place: string;
  student_agreed: boolean;
  landlord_agreed: boolean;
  confirmed_at: string | null;
  student_signed: boolean;
  landlord_signed: boolean;
  condition_items: ConditionItem[];
  equipment_items: EquipmentItem[];
  photo_paths: string[];
  notes: string;
  student_inspection_ack: boolean;
  staff_inspection_ack: boolean;
  keys_count: number;
  keys_ack: boolean;
  completed_at: string | null;
  // House checks and free remarks (migration 202612150002) — absent before it is applied.
  house_checks?: HouseCheck[];
  remarks?: Remark[];
  // Student journey (migration 202612080030) — absent before it is applied.
  contract_version?: number;
  contract_shared_at?: string | null;
  contract_decision?: "accepted" | "changes" | null;
  contract_decision_version?: number | null;
  contract_decision_at?: string | null;
  contract_change_request?: string | null;
  contract_approved_at?: string | null;
  correction_message?: string | null;
  correction_at?: string | null;
  arrival_proposed_at?: string | null;
  arrival_decision?: "accepted" | "rejected" | null;
  arrival_decision_at?: string | null;
  arrival_alternative?: string | null;
  arrival_note?: string | null;
  student_keys_received_at?: string | null;
};

export const DEFAULT_CONDITION = ["Murs, sols et plafonds", "Cuisine et installations", "Salle de bain / sanitaires", "Électricité et éclairage"];
export const DEFAULT_EQUIPMENT = ["Lit", "Matelas", "Bureau", "Chaise", "Armoire"];

// Not saved yet: what a lease without a move-in row starts from.
export function emptyMoveIn(leaseId: string): MoveIn {
  return {
    lease_contract_id: leaseId, draft_documents: [], doc_ready: false, payment_verified: false,
    appointment_date: null, appointment_time: null, first_proposed_date: null, staff_id: null, place: "",
    student_agreed: false, landlord_agreed: false, confirmed_at: null, student_signed: false, landlord_signed: false,
    condition_items: DEFAULT_CONDITION.map((label) => ({ label, value: "", note: "" })),
    equipment_items: DEFAULT_EQUIPMENT.map((label) => ({ label, qty: 1, condition: "", note: "" })),
    photo_paths: [], notes: "", student_inspection_ack: false, staff_inspection_ack: false, keys_count: 0, keys_ack: false, completed_at: null,
  };
}

export type MoveInStage = "waiting" | "confirmed" | "completed";

export function moveInStage(moveIn: MoveIn): MoveInStage {
  if (moveIn.completed_at) return "completed";
  return moveIn.confirmed_at ? "confirmed" : "waiting";
}

export const STAGE_LABEL: Record<MoveInStage, { label: string; tone: "warning" | "info" | "success" }> = {
  waiting: { label: "À coordonner", tone: "warning" },
  confirmed: { label: "RDV confirmé", tone: "info" },
  completed: { label: "Terminé", tone: "success" },
};

export function conditionComplete(items: ConditionItem[]) {
  return items.length > 0 && items.every((item) => item.value && (item.value !== FLAGGED || item.note.trim()));
}

export function equipmentComplete(items: EquipmentItem[]) {
  return items.length > 0 && items.every((item) => item.label.trim() && item.qty > 0 && item.condition && (item.condition !== FLAGGED || item.note.trim()));
}

// Every fact of the house is ticked (by key) in the saved checks.
export function houseChecked(facts: HouseFact[], checks: HouseCheck[] | undefined) {
  const ticked = new Set((checks ?? []).filter((check) => check.checked).map((check) => check.key));
  return facts.every((fact) => ticked.has(fact.key));
}

// The checks of the closing step, in the order shown. The house check is added once migration 202612150002 is applied.
export function moveInChecks(moveIn: MoveIn, context: { paymentOk: boolean; signedDocument: boolean; houseFacts?: HouseFact[] }): [string, boolean][] {
  const house: [string, boolean][] = moveIn.house_checks !== undefined && context.houseFacts?.length
    ? [["Informations de la maison vérifiées sur place", houseChecked(context.houseFacts, moveIn.house_checks)]] : [];
  return [
    ["Réservation sécurisée et paiement confirmé", context.paymentOk],
    ["Rendez-vous unique confirmé", Boolean(moveIn.confirmed_at)],
    ["Contrat préparé et PDF final signé", moveIn.doc_ready && moveIn.draft_documents.length > 0 && context.signedDocument],
    ["Signatures étudiant et propriétaire", moveIn.student_signed && moveIn.landlord_signed],
    ["État des lieux complet", conditionComplete(moveIn.condition_items)],
    ["Inventaire et équipements contrôlés", equipmentComplete(moveIn.equipment_items)],
    ...house,
    ["Constat et état des lieux reconnus", moveIn.student_inspection_ack && moveIn.staff_inspection_ack],
    ["Clés comptées et remise reconnue", moveIn.keys_count > 0 && moveIn.keys_ack],
  ];
}
