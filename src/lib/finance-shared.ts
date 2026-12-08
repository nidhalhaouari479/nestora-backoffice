// Labels and formats shared by the four finance pages (no server import here).

export type Tone = "success" | "danger" | "warning" | "info" | "neutral";
export type StatusLabel = { label: string; tone: Tone };

const amount = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const amount2 = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function tnd(value: number | null | undefined) {
  return `${amount.format(Number(value ?? 0))} TND`;
}

// Always two decimals (Remboursements & corrections).
export function tnd2(value: number | null | undefined) {
  return `${amount2.format(Number(value ?? 0))} TND`;
}

export function round2(value: number) {
  return Math.round(value * 100) / 100;
}

export function sameAmount(a: number, b: number) {
  return Math.abs(a - b) < 0.005;
}

const shortDay = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const paddedDay = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const stamp = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });

// "20 nov. 2026" from an ISO date (YYYY-MM-DD…).
export function day(date: string | null | undefined) {
  if (!date) return "—";
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return shortDay.format(new Date(Date.UTC(y, m - 1, d)));
}

// "05 nov. 2026".
export function day2(date: string | null | undefined) {
  if (!date) return "Date non renseignée";
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return paddedDay.format(new Date(Date.UTC(y, m - 1, d)));
}

// "20 nov. 2026 · 09:28" from a timestamp.
export function dayTime(iso: string | null | undefined) {
  if (!iso) return "—";
  return stamp.format(new Date(iso)).replace(/ à |, /, " · ");
}

export function monthName(month: string) {
  const [y, m] = month.split("-").map(Number);
  const label = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "—";
}

export function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// ---------------------------------------------------------------------------
// Paiements de réservation
// ---------------------------------------------------------------------------
export const BOOKING_STATUS: Record<string, StatusLabel> = {
  pending: { label: "À vérifier", tone: "warning" },
  verified: { label: "Confirmé", tone: "success" },
  mismatch: { label: "Écart à traiter", tone: "danger" },
  duplicate: { label: "Doublon suspecté", tone: "danger" },
  issue: { label: "Contesté", tone: "danger" },
  failed: { label: "Échoué", tone: "danger" },
  missing: { label: "Sans preuve", tone: "neutral" },
  cancelled: { label: "Annulé", tone: "neutral" },
  refunded: { label: "Remboursé", tone: "success" },
};

export const LOCKED_BOOKING = ["verified", "refunded", "cancelled"];

export const PAYMENT_PURPOSE: Record<string, string> = {
  initial: "Acompte sur premier loyer",
  balance: "Solde du premier loyer",
};

export const VERIFY_SOURCES = [
  ["bank", "Relevé bancaire consulté"],
  ["provider", "Transaction confirmée chez le prestataire"],
  ["landlord", "Relevé bancaire du propriétaire consulté"],
  ["cash", "Journal de caisse et reçu signé contrôlés"],
  ["declaration", "Simple déclaration du propriétaire (non suffisante)"],
] as const;

export const STORED_SOURCE: Record<string, string> = {
  bank: "Relevé bancaire consulté",
  provider: "Prestataire de paiement consulté",
  landlord: "Relevé du propriétaire consulté",
  cash: "Journal de caisse et reçu signé",
};

export const VERIFY_METHODS = ["Virement bancaire", "Carte / prestataire", "Espèces enregistrées"] as const;

export const RECIPIENT: Record<string, string> = { nestora: "AlmaDwell", landlord: "Propriétaire" };

// ---------------------------------------------------------------------------
// Loyers mensuels
// ---------------------------------------------------------------------------
export type RentStatus = "due" | "partial" | "overdue" | "paid" | "reported";

export const RENT_STATUS: Record<RentStatus, StatusLabel> = {
  due: { label: "À payer", tone: "neutral" },
  partial: { label: "Partiel", tone: "warning" },
  overdue: { label: "En retard", tone: "danger" },
  paid: { label: "Payé confirmé", tone: "success" },
  reported: { label: "Déclaré payé", tone: "info" },
};

export const RENT_SOURCES_NESTORA = ["Relevé bancaire AlmaDwell consulté", "Prestataire de paiement confirmé"] as const;
export const RENT_SOURCES_OWNER = ["Déclaration écrite du propriétaire", "Reçu remis par le propriétaire", "Confirmation directe du propriétaire"] as const;

// ---------------------------------------------------------------------------
// Commissions & reversements
// ---------------------------------------------------------------------------
export type SplitStatus = "due" | "scheduled" | "paid" | "waiting" | "disputed" | "overdue";

export const SPLIT_STATUS: Record<SplitStatus, StatusLabel> = {
  due: { label: "À régler", tone: "warning" },
  scheduled: { label: "Programmé", tone: "info" },
  paid: { label: "Réglé", tone: "success" },
  waiting: { label: "En attente du loyer", tone: "neutral" },
  disputed: { label: "Contesté", tone: "danger" },
  overdue: { label: "En retard", tone: "danger" },
};

export const SETTLEMENT_METHODS = ["Virement bancaire", "Dépôt bancaire", "Espèces (reçu signé)"] as const;

// ---------------------------------------------------------------------------
// Remboursements & corrections
// ---------------------------------------------------------------------------
export type CaseStatus = "review" | "pending" | "approved" | "done" | "refused";

export const CASE_STATUS: Record<CaseStatus, StatusLabel> = {
  review: { label: "À examiner", tone: "warning" },
  pending: { label: "En attente d’approbation", tone: "info" },
  approved: { label: "Approuvé · à exécuter", tone: "success" },
  done: { label: "Terminé", tone: "success" },
  refused: { label: "Refusé", tone: "danger" },
};

export const CASE_KIND: Record<string, string> = { refund: "Remboursement", correction: "Correction de paiement" };

export const REFUND_METHODS = ["Virement bancaire", "Prestataire de paiement", "Autre moyen justifié"] as const;
export const CORRECTION_SOURCES = ["Relevé bancaire consulté", "Prestataire de paiement confirmé", "Relevé du propriétaire consulté"] as const;

// Roles allowed to approve a financial decision (never the person who proposed it).
export const APPROVER_ROLES = ["super_admin", "finance", "operations_manager"];

// ---------------------------------------------------------------------------
// Loyers mensuels · démarches des étudiants (Mon loyer, migration 202612080041_student_rent.sql)
// ---------------------------------------------------------------------------
export type StudentSubmissionStatus = "ready" | "submitted" | "validated" | "correction" | "cancelled";

export const STUDENT_SUBMISSION_STATUS: Record<StudentSubmissionStatus, StatusLabel> = {
  ready: { label: "Espèces prêtes · collecte en attente", tone: "info" },
  submitted: { label: "Justificatif à vérifier", tone: "warning" },
  validated: { label: "Validé", tone: "success" },
  correction: { label: "Correction demandée", tone: "danger" },
  cancelled: { label: "Annulé", tone: "neutral" },
};

export type StudentDelayStatus = "pending" | "approved" | "rejected" | "reported";

export const STUDENT_DELAY_STATUS: Record<StudentDelayStatus, StatusLabel> = {
  pending: { label: "Délai demandé · à décider", tone: "warning" },
  approved: { label: "Délai accordé", tone: "success" },
  rejected: { label: "Délai refusé", tone: "danger" },
  reported: { label: "Retard signalé", tone: "info" },
};

// Independent check required before validating a student's proof (never the proof alone).
export const STUDENT_RENT_SOURCES_NESTORA = ["Relevé bancaire AlmaDwell consulté", "Journal de caisse et reçu signé contrôlés"] as const;
export const STUDENT_RENT_SOURCES_OWNER = ["Confirmation directe du propriétaire", "Déclaration écrite du propriétaire", "Reçu remis par le propriétaire"] as const;
