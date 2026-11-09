import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { loadLandlordRecords } from "@/lib/landlord-records";
import { money, monthLabel, statementStatus } from "@/lib/landlord-shared";
import { VISIT_STATUSES, formatDate } from "@/lib/students";
import { Pill, TablePanel } from "@/components/landlord/Records";

export const metadata: Metadata = { title: "Finances étudiants" };

const PAYMENT_STATUS: Record<string, { label: string; tone: string }> = {
  submitted: { label: "À vérifier", tone: "warning" },
  reconciled: { label: "Vérifié", tone: "success" },
  rejected: { label: "Refusé", tone: "danger" },
};
const PAYMENT_KIND: Record<string, string> = { initial: "Instant Booking (acompte)", balance: "Solde" };

const TABS = [
  { key: "payments", label: "Paiements Instant Booking" },
  { key: "visits", label: "Visites payantes" },
  { key: "rents", label: "Loyers payés à Nestora" },
] as const;

type PaymentRow = {
  id: string; reference: string; amount_tnd: number; status: string; kind: string | null; submitted_at: string; reconciled_at: string | null;
  student_id: string | null; payer_name: string | null; listings: { title: string } | null;
};
type VisitRow = { id: string; reference: string; fee_tnd: number; status: string; created_at: string; student_id: string; listings: { title: string } | null };

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// What students pay: Instant Booking payments, paid visits (beyond the 3 free ones) and rents collected by Nestora (mandat complet).
// Read with the service role after the landlord_finance.manage check (requireStaff).
export default async function StudentFinancesPage({ searchParams }: PageProps<"/finance-students">) {
  await requireStaff("finance-students");
  const query = await searchParams;
  const tab = TABS.some((item) => item.key === query.tab) ? (query.tab as (typeof TABS)[number]["key"]) : "payments";
  const q = typeof query.q === "string" ? query.q.trim() : "";
  const admin = getSupabaseAdmin();

  const [paymentsResult, visitsResult, records] = await Promise.all([
    admin.from("payments").select("id, reference, amount_tnd, status, kind, submitted_at, reconciled_at, student_id, payer_name, listings(title)")
      .order("submitted_at", { ascending: false }).limit(500),
    admin.from("visit_requests").select("id, reference, fee_tnd, status, created_at, student_id, listings(title)")
      .gt("fee_tnd", 0).order("created_at", { ascending: false }).limit(500),
    loadLandlordRecords(admin, null, { mode: "delegated" }),
  ]);
  const payments = (paymentsResult.data ?? []) as unknown as PaymentRow[];
  const visits = (visitsResult.data ?? []) as unknown as VisitRow[];
  const rents = records.statements;

  const ids = [...new Set([...payments.map((row) => row.student_id), ...visits.map((row) => row.student_id), ...rents.map((row) => row.student_id)].filter((id): id is string => Boolean(id)))];
  const { data: profiles } = ids.length
    ? await admin.from("student_profiles").select("user_id, first_name, last_name, phone_country_code, phone_number").in("user_id", ids)
    : { data: [] };
  const people = new Map(((profiles ?? []) as { user_id: string; first_name: string; last_name: string; phone_country_code: string; phone_number: string }[])
    .map((row) => [row.user_id, { name: `${row.first_name} ${row.last_name}`.trim(), phone: `${row.phone_country_code} ${row.phone_number}` }]));
  const who = (id: string | null, fallback: string) => (id && people.get(id)) || { name: fallback, phone: "" };

  const term = normalize(q);
  const match = (...parts: (string | null | undefined)[]) => !term || normalize(parts.filter(Boolean).join(" ")).includes(term);
  const shownPayments = payments.filter((row) => match(row.reference, who(row.student_id, row.payer_name ?? "").name, row.payer_name, row.listings?.title));
  const shownVisits = visits.filter((row) => match(row.reference, who(row.student_id, "").name, row.listings?.title));
  const shownRents = rents.filter((row) => match(row.lease_reference, row.student_name, row.listing_title, row.landlord_name));

  const toVerify = payments.filter((row) => row.status === "submitted");
  const sum = <T,>(rows: T[], value: (row: T) => number) => rows.reduce((total, row) => total + value(row), 0);
  const billedVisits = visits.filter((row) => row.status !== "cancelled");
  const kpis = [
    { tone: "yellow", label: "Paiements à vérifier", value: money(sum(toVerify, (row) => row.amount_tnd)), hint: `${toVerify.length} virement${toVerify.length > 1 ? "s" : ""} reçu${toVerify.length > 1 ? "s" : ""}` },
    { tone: "green", label: "Paiements vérifiés", value: money(sum(payments.filter((row) => row.status === "reconciled"), (row) => row.amount_tnd)), hint: "Instant Booking" },
    { tone: "blue", label: "Frais de visite", value: money(sum(billedVisits, (row) => row.fee_tnd)), hint: `${billedVisits.length} visite${billedVisits.length > 1 ? "s" : ""} payante${billedVisits.length > 1 ? "s" : ""}` },
    { tone: "pink", label: "Loyers attendus", value: money(sum(rents.filter((row) => row.status === "due"), (row) => row.rent_tnd)), hint: "Mandat Nestora, pas encore payés" },
  ];
  const href = (key: string) => `/finance-students?${new URLSearchParams({ tab: key, ...(q ? { q } : {}) }).toString()}`;

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Contrats & finances</p>
          <h2>Finances étudiants</h2>
          <p>Tout ce que les étudiants paient : Instant Booking, visites au-delà des 3 gratuites et loyers encaissés par Nestora. Montants calculés sur le prix affiché (pourcentage inclus).</p>
        </div>
      </div>
      {(paymentsResult.error || visitsResult.error || records.missingTables) && (
        <p className="notice notice-error flash" role="alert">Certaines données sont indisponibles : vérifie que les migrations 202611090003 et 202611090006 sont appliquées.</p>
      )}

      <ul className="kpi-grid kpi-4">
        {kpis.map((kpi) => <li key={kpi.label} className={`kpi kpi-${kpi.tone}`}><p>{kpi.label}</p><strong>{kpi.value}</strong><small>{kpi.hint}</small></li>)}
      </ul>

      <div className="tabs-row">
        <nav className="tabs" aria-label="Type de paiement">
          {TABS.map((item) => <Link key={item.key} href={href(item.key)} className="tab" aria-current={item.key === tab ? "page" : undefined}>{item.label}</Link>)}
        </nav>
        <form className="table-filters" role="search">
          <input type="hidden" name="tab" value={tab} />
          <label className="filter-search small">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Rechercher</span>
            <input name="q" defaultValue={q} placeholder="Étudiant, maison ou référence" />
          </label>
        </form>
      </div>

      {tab === "payments" && (
        <TablePanel title="Paiements Instant Booking" hint="Virements envoyés par les étudiants sur le RIB de Nestora." count={shownPayments.length} empty="Aucun paiement.">
          <table className="data-table">
            <thead><tr><th>Référence</th><th>Étudiant</th><th>Maison</th><th>Type</th><th>Montant</th><th>Envoyé le</th><th>Statut</th></tr></thead>
            <tbody>
              {shownPayments.map((row) => {
                const person = who(row.student_id, row.payer_name ?? "Étudiant");
                return (
                  <tr key={row.id}>
                    <td className="mono">{row.reference}</td>
                    <td>{row.student_id ? <Link href={`/students/${row.student_id}`} className="table-link">{person.name}</Link> : person.name}{person.phone && <small>{person.phone}</small>}</td>
                    <td>{row.listings?.title ?? "—"}</td>
                    <td>{PAYMENT_KIND[row.kind ?? "initial"] ?? row.kind}</td>
                    <td className="nowrap"><strong>{money(row.amount_tnd)}</strong></td>
                    <td className="nowrap">{formatDate(row.submitted_at, true)}</td>
                    <td><Pill status={PAYMENT_STATUS[row.status]} />{row.reconciled_at && <small>{formatDate(row.reconciled_at)}</small>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TablePanel>
      )}

      {tab === "visits" && (
        <TablePanel title="Visites payantes" hint="Demandes au-delà des 3 visites gratuites (frais fixés dans Réglages). Une visite annulée avant le rendez-vous n’est pas facturée."
          count={shownVisits.length} empty="Aucune visite payante.">
          <table className="data-table">
            <thead><tr><th>Référence</th><th>Étudiant</th><th>Maison</th><th>Frais</th><th>Demandée le</th><th>Visite</th></tr></thead>
            <tbody>
              {shownVisits.map((row) => {
                const person = who(row.student_id, "Étudiant");
                return (
                  <tr key={row.id}>
                    <td className="mono">{row.reference}</td>
                    <td><Link href={`/students/${row.student_id}`} className="table-link">{person.name}</Link>{person.phone && <small>{person.phone}</small>}</td>
                    <td>{row.listings?.title ?? "—"}</td>
                    <td className="nowrap"><strong>{row.status === "cancelled" ? <s>{money(row.fee_tnd)}</s> : money(row.fee_tnd)}</strong>{row.status === "cancelled" && <small>Non facturée</small>}</td>
                    <td className="nowrap">{formatDate(row.created_at, true)}</td>
                    <td><Pill status={VISIT_STATUSES[row.status]} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TablePanel>
      )}

      {tab === "rents" && (
        <TablePanel title="Loyers payés à Nestora" hint="Clients en mandat complet : l’étudiant paie son loyer à Nestora. Pour les clients responsables, l’étudiant paie directement le propriétaire."
          count={shownRents.length} empty="Aucun loyer. Génère le mois dans Finances · mandat Nestora.">
          <table className="data-table">
            <thead><tr><th>Mois</th><th>Étudiant</th><th>Maison</th><th>Client</th><th>Loyer</th><th>Statut</th></tr></thead>
            <tbody>
              {shownRents.map((row) => {
                const person = who(row.student_id, row.student_name);
                return (
                  <tr key={row.id}>
                    <td className="nowrap"><strong>{monthLabel(row.month)}</strong><small className="mono">{row.lease_reference}</small></td>
                    <td>{row.student_id ? <Link href={`/students/${row.student_id}`} className="table-link">{person.name}</Link> : person.name}{person.phone && <small>{person.phone}</small>}</td>
                    <td>{row.listing_title}</td>
                    <td><Link href={`/landlords/${row.landlord_id}/finances`} className="table-link">{row.landlord_name}</Link></td>
                    <td className="nowrap"><strong>{money(row.rent_tnd)}</strong></td>
                    <td><Pill status={row.status === "due" ? { label: "À payer par l’étudiant", tone: "warning" } : statementStatus(row.management_mode, row.status)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TablePanel>
      )}
    </div>
  );
}
