import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Banknote, CircleDollarSign, FileText, HandCoins, Percent, Wallet } from "lucide-react";
import {
  CONTRACT_STATUS, LANDLORD_MODES, dayLabel, money, monthLabel, periodLabel, rate, ratesLabel, statementStatus, statementTotals,
  type LandlordContract, type LandlordMode, type LeaseContract, type Statement,
} from "@/lib/landlord-shared";
import type { StudentContact } from "@/lib/landlord-records";

// Views shared by the team portal (/landlords/[id]/…) and the client portal (/client/…).

export function Pill({ status }: { status?: { label: string; tone: string } }) {
  return <span className={`pill pill-${status?.tone ?? "neutral"}`}>{status?.label ?? "—"}</span>;
}

export function ModePill({ mode }: { mode: LandlordMode }) {
  return <span className={`pill ${mode === "direct" ? "pill-warning" : "pill-info"}`}>{LANDLORD_MODES[mode].short}</span>;
}

export function TablePanel({ title, hint, count, empty, action, children }: { title: string; hint: string; count: number; empty: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel table-panel">
      <header className="panel-header table-panel-header">
        <div>
          <h3>{title} <span className="muted">({count})</span></h3>
          <p>{hint}</p>
        </div>
        {action}
      </header>
      {count === 0 ? <p className="panel-empty">{empty}</p> : <div className="table-scroll">{children}</div>}
    </section>
  );
}

// Client column on team pages that list every client.
function ClientCell({ id, name, reference, page }: { id: string; name?: string; reference?: string; page: "contracts" | "finances" }) {
  return <td><Link href={`/landlords/${id}/${page}`} className="table-link">{name ?? "Client"}</Link>{reference && <small className="mono">{reference}</small>}</td>;
}

function DocLink({ url }: { url: string | null }) {
  return url ? <a href={url} target="_blank" rel="noreferrer" className="table-link"><FileText size={14} aria-hidden="true" />Ouvrir</a> : <span className="muted">—</span>;
}

// The contract in force with AlmaDwell, as a definition list.
export function ContractSummary({ contract, mode }: { contract: LandlordContract | null; mode: LandlordMode }) {
  const info = LANDLORD_MODES[contract?.management_mode ?? mode];
  if (!contract) return <p className="panel-empty">Aucun contrat en vigueur avec AlmaDwell.</p>;
  const items: [string, ReactNode][] = [
    ["Référence", <span key="ref" className="mono">{contract.reference}</span>],
    ["Type de contrat", info.label],
    ["Pourcentages AlmaDwell", `${ratesLabel(contract.commission_rate, contract.client_commission_rate)} (sur le prix saisi)`],
    ["Période", periodLabel(contract.start_date, contract.end_date)],
    ["Signé le", dayLabel(contract.signed_on)],
    ["Statut", <Pill key="status" status={CONTRACT_STATUS[contract.status]} />],
    ["Encaissement des loyers", info.rentFlow],
    ["Accès aux étudiants", info.studentAccess],
    ["Document signé", <DocLink key="doc" url={contract.document_url} />],
  ];
  return (
    <dl className="info-list">
      {items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  );
}

export function ContractsTable({ contracts, action, showClient = false }: { contracts: LandlordContract[]; action?: (contract: LandlordContract) => ReactNode; showClient?: boolean }) {
  return (
    <table className="data-table">
      <thead><tr><th>Référence</th>{showClient && <th>Client</th>}<th>Type</th><th>Taux</th><th>Période</th><th>Signé le</th><th>Document</th><th>Statut</th>{action && <th><span className="sr-only">Actions</span></th>}</tr></thead>
      <tbody>
        {contracts.map((contract) => (
          <tr key={contract.id}>
            <td className="mono">{contract.reference}</td>
            {showClient && <ClientCell id={contract.landlord_id} name={contract.landlord_name} reference={contract.landlord_reference} page="contracts" />}
            <td><ModePill mode={contract.management_mode} /></td>
            <td className="nowrap">+{rate(contract.commission_rate)}<small>−{rate(contract.client_commission_rate ?? 0)} client</small></td>
            <td className="nowrap">{periodLabel(contract.start_date, contract.end_date)}</td>
            <td className="nowrap">{dayLabel(contract.signed_on)}</td>
            <td><DocLink url={contract.document_url} /></td>
            <td><Pill status={CONTRACT_STATUS[contract.status]} /></td>
            {action && <td className="table-actions">{action(contract)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Student column: the contacts map is already filtered by the client's type (name + phone, or everything).
function StudentCell({ lease, contact }: { lease: LeaseContract; contact?: StudentContact }) {
  const details = contact?.details;
  return (
    <>
      <strong>{contact?.name || lease.student_name}</strong>
      <small>{contact?.phone || lease.student_phone}</small>
      {details && (
        <small>{[details.email, details.university, details.gender, details.channel && `Préfère ${details.channel}`].filter(Boolean).join(" · ") || "—"}</small>
      )}
    </>
  );
}

export function LeasesTable({ leases, contacts, action, showClient = false }: { leases: LeaseContract[]; contacts?: Map<string, StudentContact>; action?: (lease: LeaseContract) => ReactNode; showClient?: boolean }) {
  return (
    <table className="data-table">
      <thead><tr><th>Référence</th><th>Étudiant</th><th>Maison</th>{showClient && <th>Client</th>}<th>Loyer étudiant</th><th>Caution</th><th>Période</th><th>Signé</th><th>Document</th><th>Statut</th>{action && <th><span className="sr-only">Actions</span></th>}</tr></thead>
      <tbody>
        {leases.map((lease) => (
          <tr key={lease.id}>
            <td className="mono">{lease.reference}</td>
            <td><StudentCell lease={lease} contact={lease.student_id ? contacts?.get(lease.student_id) : undefined} /></td>
            <td>{lease.listing_title}</td>
            {showClient && <ClientCell id={lease.landlord_id} name={lease.landlord_name} reference={lease.landlord_reference} page="contracts" />}
            <td className="nowrap">{money(lease.monthly_rent_tnd)}<small>{lease.owner_rent_tnd !== undefined && lease.owner_rent_tnd !== lease.monthly_rent_tnd ? `Saisi : ${money(lease.owner_rent_tnd)}` : "/ mois"}</small>
              {Number(lease.partner_discount_pct ?? 0) > 0 && <small className="partner-note">★ −{rate(Number(lease.partner_discount_pct))} pendant {lease.partner_discount_months} mois</small>}</td>
            <td className="nowrap">{money(lease.deposit_tnd)}</td>
            <td className="nowrap">{periodLabel(lease.start_date, lease.end_date)}</td>
            <td className="nowrap">{lease.signed_on ? dayLabel(lease.signed_on) : "—"}<small>{LANDLORD_MODES[lease.collected_by].signer}</small></td>
            <td><DocLink url={lease.document_url} /></td>
            <td><Pill status={CONTRACT_STATUS[lease.status]} /></td>
            {action && <td className="table-actions">{action(lease)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function StatementsTable({ statements, action, showClient = false }: { statements: Statement[]; action?: (statement: Statement) => ReactNode; showClient?: boolean }) {
  return (
    <table className="data-table">
      <thead><tr><th>Mois</th>{showClient && <th>Client</th>}<th>Maison · étudiant</th><th>Encaissé par</th><th>Loyer étudiant</th><th>Part AlmaDwell</th><th>Net client</th><th>Statut</th>{action && <th><span className="sr-only">Actions</span></th>}</tr></thead>
      <tbody>
        {statements.map((row) => {
          const direct = row.management_mode === "direct";
          return (
            <tr key={row.id}>
              <td className="nowrap"><strong>{monthLabel(row.month)}</strong><small className="mono">{row.lease_reference}</small></td>
              {showClient && <ClientCell id={row.landlord_id} name={row.landlord_name} reference={row.landlord_reference} page="finances" />}
              <td>{row.listing_title}<small>{row.student_name}</small></td>
              <td className="nowrap">{direct ? "Client" : "AlmaDwell"}</td>
              <td className="nowrap">{money(row.rent_tnd)}{Number(row.partner_discount_tnd ?? 0) > 0 && <small className="partner-note">★ réduction faculté −{money(row.partner_discount_tnd ?? 0)}</small>}</td>
              <td className="nowrap">{money(row.commission_tnd)}<small>+{rate(row.commission_rate)} étudiant{Number(row.client_commission_tnd ?? 0) > 0 ? ` · −${rate(row.client_commission_rate ?? 0)} client (${money(row.client_commission_tnd ?? 0)})` : ""}</small></td>
              <td className="nowrap">{money(row.net_to_landlord_tnd)}</td>
              <td><Pill status={statementStatus(row.management_mode, row.status)} />{row.payment_reference && <small className="mono">{row.payment_reference}</small>}</td>
              {action && <td className="table-actions">{action(row)}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// Four totals; their meaning follows the client's type.
export function FinanceKpis({ mode, statements, audience }: { mode: LandlordMode; statements: Statement[]; audience: "team" | "client" }) {
  const totals = statementTotals(statements);
  const you = audience === "client";
  const kpis = mode === "direct"
    ? [
      { tone: "sand", icon: Banknote, label: you ? "Loyers encaissés par toi" : "Loyers encaissés par le client", value: money(totals.rent), hint: `${statements.length} loyer${statements.length > 1 ? "s" : ""}` },
      { tone: "blue", icon: Percent, label: "Part AlmaDwell", value: money(totals.commission), hint: "Total sur la période" },
      { tone: "pink", icon: ArrowUpRight, label: you ? "Part AlmaDwell à payer" : "Part AlmaDwell à recevoir", value: money(totals.commissionDue), hint: totals.commissionDue ? "À verser à AlmaDwell" : "Rien en attente" },
      { tone: "green", icon: HandCoins, label: you ? "Part AlmaDwell payée" : "Part AlmaDwell reçue", value: money(totals.commissionPaid), hint: "Réglée à AlmaDwell" },
    ]
    : [
      { tone: "sand", icon: Banknote, label: "Loyers attendus", value: money(totals.rentAwaited), hint: "Pas encore payés à AlmaDwell" },
      { tone: "blue", icon: CircleDollarSign, label: "Part AlmaDwell", value: money(totals.commission), hint: "Total sur la période" },
      { tone: "yellow", icon: Wallet, label: you ? "À te verser" : "À verser au client", value: money(totals.toPayOut), hint: "Loyers encaissés, versement à faire" },
      { tone: "green", icon: ArrowDownLeft, label: you ? "Déjà versé" : "Versé au client", value: money(totals.paidOut), hint: "Prix saisi du client" },
    ];
  return (
    <ul className="kpi-grid kpi-4">
      {kpis.map(({ tone, icon: Icon, label, value, hint }) => (
        <li key={label} className={`kpi kpi-${tone}`}>
          <span className="kpi-icon"><Icon size={16} aria-hidden="true" /></span>
          <p>{label}</p>
          <strong>{value}</strong>
          <small>{hint}</small>
        </li>
      ))}
    </ul>
  );
}
