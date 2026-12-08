import type { LandlordMode } from "./catalog-shared";
import type { Tone } from "./ops";

// Shared by the team portal and the client portal (no server import here).

export type { LandlordMode };

export const LANDLORD_MODES: Record<LandlordMode, {
  label: string; short: string; rateLabel: string; summary: string; rentFlow: string; studentAccess: string; signer: string;
}> = {
  direct: {
    label: "Client responsable",
    short: "Responsable",
    rateLabel: "Part AlmaDwell",
    summary: "Le client est en contact avec l’étudiant, encaisse lui-même le loyer et verse chaque mois à AlmaDwell sa part (le pourcentage ajouté au prix).",
    rentFlow: "L’étudiant paie le prix affiché au client. Le client verse chaque mois à AlmaDwell la différence avec son prix saisi.",
    studentAccess: "Voit toutes les coordonnées des étudiants qui louent ses maisons.",
    signer: "Signé entre le client et l’étudiant",
  },
  delegated: {
    label: "Mandat complet AlmaDwell",
    short: "Mandat AlmaDwell",
    rateLabel: "Part AlmaDwell",
    summary: "Le client confie tout à AlmaDwell : AlmaDwell encaisse le loyer, garde sa part (le pourcentage ajouté au prix) et lui verse son prix saisi.",
    rentFlow: "L’étudiant paie le prix affiché à AlmaDwell. AlmaDwell garde sa part et verse au client son prix saisi.",
    studentAccess: "Voit uniquement le nom et le numéro des étudiants.",
    signer: "Signé par AlmaDwell pour le compte du client",
  },
};

export const CONTRACT_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Brouillon", tone: "neutral" },
  active: { label: "En vigueur", tone: "success" },
  ended: { label: "Terminé", tone: "info" },
  cancelled: { label: "Annulé", tone: "danger" },
};

export const CONTRACT_STATUS_VALUES = ["draft", "active", "ended", "cancelled"] as const;
export type ContractStatus = (typeof CONTRACT_STATUS_VALUES)[number];
export type StatementStatus = "due" | "collected" | "settled";

export type LandlordContract = {
  id: string; reference: string; landlord_id: string; management_mode: LandlordMode; commission_rate: number; client_commission_rate?: number;
  start_date: string; end_date: string | null; status: ContractStatus; signed_on: string | null; document_url: string | null; document_path?: string | null; notes: string; created_at: string;
  end_reason?: string | null;
} & ClientRef;

// Client of a record, filled in when lists cover every client (team pages).
export type ClientRef = { landlord_name?: string; landlord_reference?: string };

export type LeaseContract = {
  id: string; reference: string; landlord_id: string; listing_id: string; listing_title: string; rental_case_id: string | null; student_id: string | null;
  student_name: string; student_phone: string; monthly_rent_tnd: number; owner_rent_tnd?: number; client_commission_pct?: number; partner_discount_pct?: number; partner_discount_months?: number; deposit_tnd: number; start_date: string; end_date: string;
  collected_by: LandlordMode; status: ContractStatus; signed_on: string | null; document_url: string | null; document_path?: string | null; notes: string; created_at: string;
} & ClientRef;

export type Statement = {
  id: string; landlord_id: string; lease_contract_id: string; month: string; management_mode: LandlordMode;
  rent_tnd: number; commission_rate: number; commission_tnd: number; net_to_landlord_tnd: number; status: StatementStatus;
  client_commission_rate?: number; client_commission_tnd?: number; partner_discount_pct?: number; partner_discount_tnd?: number;
  collected_at: string | null; settled_at: string | null; payment_reference: string | null;
  lease_reference: string; listing_title: string; student_name: string; student_id: string | null;
} & ClientRef;

// What each status means depends on who collects the rent.
export function statementStatus(mode: LandlordMode, status: StatementStatus): { label: string; tone: Tone } {
  if (mode === "direct") {
    return status === "settled" ? { label: "Part AlmaDwell payée", tone: "success" } : { label: "Part AlmaDwell à payer", tone: "warning" };
  }
  if (status === "settled") return { label: "Versé au client", tone: "success" };
  if (status === "collected") return { label: "Encaissé par AlmaDwell", tone: "info" };
  return { label: "Loyer attendu", tone: "warning" };
}

// Next step the team can record for a statement line (null = nothing left to do).
export function nextStatementStep(mode: LandlordMode, status: StatementStatus): { to: StatementStatus; label: string } | null {
  if (status === "settled") return null;
  if (mode === "direct") return { to: "settled", label: "Part AlmaDwell reçue" };
  return status === "due" ? { to: "collected", label: "Loyer encaissé" } : { to: "settled", label: "Versement effectué" };
}

export type StatementTotals = {
  rent: number; commission: number; net: number;
  commissionDue: number; commissionPaid: number; // direct
  rentAwaited: number; toPayOut: number; paidOut: number; // delegated
};

export function statementTotals(rows: Statement[]): StatementTotals {
  const totals: StatementTotals = { rent: 0, commission: 0, net: 0, commissionDue: 0, commissionPaid: 0, rentAwaited: 0, toPayOut: 0, paidOut: 0 };
  for (const row of rows) {
    totals.rent += row.rent_tnd;
    totals.commission += Number(row.commission_tnd);
    totals.net += Number(row.net_to_landlord_tnd);
    if (row.management_mode === "direct") {
      if (row.status === "settled") totals.commissionPaid += Number(row.commission_tnd);
      else totals.commissionDue += Number(row.commission_tnd);
    } else if (row.status === "due") totals.rentAwaited += row.rent_tnd;
    else if (row.status === "collected") totals.toPayOut += Number(row.net_to_landlord_tnd);
    else totals.paidOut += Number(row.net_to_landlord_tnd);
  }
  return totals;
}

const moneyFormat = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export function money(value: number) {
  return `${moneyFormat.format(value)} DT`;
}

export function rate(value: number) {
  return `${moneyFormat.format(Number(value))} %`;
}

// The two AlmaDwell percentages: "+10 % étudiant · −5 % client".
export function ratesLabel(student: number, client: number | undefined) {
  return `+${rate(student)} étudiant · −${rate(Number(client ?? 0))} client`;
}

export function monthLabel(month: string) {
  const [year, m] = month.split("-").map(Number);
  const label = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, m - 1, 1)));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function dayLabel(date: string | null) {
  if (!date) return "—";
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function periodLabel(start: string, end: string | null) {
  return end ? `${dayLabel(start)} → ${dayLabel(end)}` : `Depuis le ${dayLabel(start)}`;
}
