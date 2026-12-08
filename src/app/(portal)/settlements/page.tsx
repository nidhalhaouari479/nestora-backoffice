import type { Metadata } from "next";
import Link from "next/link";
import { Clock, CreditCard, Home, Search, Wallet } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { todayInTunis } from "@/lib/calendar";
import { SPLIT_STATUS, day2, monthName, normalize, shiftMonth, tnd } from "@/lib/finance-shared";
import { lineCode, loadMonthLines, monthChoices, type MonthLine } from "@/lib/finance-rents";
import { loadFinanceEvents } from "@/lib/finance";
import { Pill } from "@/components/landlord/Records";
import { Flash } from "@/components/admin/Flash";
import { Select } from "@/components/admin/Select";
import { MonthNav } from "@/components/admin/MonthNav";
import { CancelScheduleDialog, DisputeDialog, RecordSettlementDialog, ScheduleDialog, SettlementDueForm } from "./SettlementDialogs";

export const metadata: Metadata = { title: "Commissions & reversements" };

const MODE_FILTER = [["all", "Tous les mandats"], ["delegated", "Mandat AlmaDwell"], ["direct", "Propriétaire direct"]] as const;
const STATUS_FILTER = [["all", "Tous les statuts"], ["due", "À régler"], ["disputed", "Contesté"], ["overdue", "En retard"], ["scheduled", "Programmé"], ["paid", "Réglé"], ["waiting", "En attente du loyer"]] as const;

const pct = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

// Répartition par contrat et par mois : part AlmaDwell, part propriétaire et règlements effectivement enregistrés.
export default async function SettlementsPage({ searchParams }: PageProps<"/settlements">) {
  const staff = await requireStaff("settlements");
  const query = await searchParams;
  const today = todayInTunis();
  const month = typeof query.m === "string" && /^\d{4}-\d{2}$/.test(query.m) ? query.m : today.slice(0, 7);
  const q = typeof query.q === "string" ? query.q.trim() : "";
  const mode = typeof query.mode === "string" && MODE_FILTER.some(([key]) => key === query.mode) ? query.mode : "all";
  const status = typeof query.status === "string" && STATUS_FILTER.some(([key]) => key === query.status) ? query.status : "all";
  const canManage = staff.permissions.includes("landlord_finance.manage");

  const { lines, missingTables } = await loadMonthLines(today);
  const inMonth = lines.filter((line) => line.month === month);
  const term = normalize(q);
  const visible = inMonth.filter((line) => (mode === "all" || line.mode === mode) && (status === "all" || line.splitStatus === status)
    && (!term || normalize(`${lineCode("REP", line)} ${line.leaseRef} ${line.student} ${line.landlord} ${line.unit}`).includes(term)));
  const selected = visible.find((line) => line.id === query.id) ?? visible[0] ?? null;
  const events = selected ? (await loadFinanceEvents("statement", [selected.id])).get(selected.id) ?? [] : [];

  const baseParams = { m: month, ...(q ? { q } : {}), ...(mode !== "all" ? { mode } : {}), ...(status !== "all" ? { status } : {}) };
  const link = (line: MonthLine) => `/settlements?${new URLSearchParams({ ...baseParams, id: line.id }).toString()}`;
  const months = monthChoices(month, lines, shiftMonth);

  const sum = (rows: MonthLine[], value: (line: MonthLine) => number) => rows.reduce((total, line) => total + value(line), 0);
  const delegated = inMonth.filter((line) => line.mode === "delegated");
  const direct = inMonth.filter((line) => line.mode === "direct");
  const kpis = [
    { tone: "green", icon: Wallet, label: "Commissions reçues", value: tnd(sum(delegated, (line) => (line.fullyPaid ? line.share : 0)) + sum(direct, (line) => line.settled)), hint: "Retenues sur loyer et virements reçus" },
    { tone: "blue", icon: CreditCard, label: "Part AlmaDwell calculée", value: tnd(sum(inMonth, (line) => (line.fullyPaid ? line.share : 0))), hint: "Selon les contrats clients" },
    { tone: "yellow", icon: Home, label: "Reste à verser aux propriétaires", value: tnd(sum(delegated, (line) => line.balance)), hint: "Mandats AlmaDwell uniquement" },
    { tone: "green", icon: Clock, label: "Commissions à recevoir", value: tnd(sum(direct, (line) => line.balance)), hint: "Loyers encaissés directement" },
  ];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h2>Commissions & reversements</h2>
          <p>Répartition par contrat et par mois : part AlmaDwell, part propriétaire et règlements effectivement enregistrés.</p>
        </div>
      </div>
      <Flash saved={query.saved} />
      {missingTables && <p className="notice notice-error flash" role="alert">Règlements indisponibles : applique la migration 202611240002_finance_operations.sql.</p>}

      <ul className="kpi-grid kpi-4">
        {kpis.map((kpi) => (
          <li key={kpi.label} className={`kpi kpi-${kpi.tone}`}>
            <span className="kpi-icon"><kpi.icon size={18} aria-hidden="true" /></span>
            <p>{kpi.label}</p><strong>{kpi.value}</strong><small>{kpi.hint}</small>
          </li>
        ))}
      </ul>

      <div className="fin-split table-first">
        <section className="panel table-panel fin-table-panel" aria-label="Registre des règlements">
          <header className="panel-header table-panel-header">
            <div><h3>Répartition des loyers</h3><p>Une ligne par contrat et par mois. Montants issus des obligations et encaissements vérifiés.</p></div>
            <span className="count-chip">{visible.length} ligne{visible.length > 1 ? "s" : ""}</span>
          </header>
          <div className="fin-toolbar">
            <MonthNav month={month} months={months} basePath="/settlements" params={{ ...baseParams }} picker={false} />
            <form className="fin-filters inline" role="search">
              <input type="hidden" name="m" value={month} />
              <label className="filter-search">
                <Search size={16} aria-hidden="true" />
                <span className="sr-only">Rechercher</span>
                <input name="q" defaultValue={q} placeholder="Étudiant, propriétaire ou contrat..." />
              </label>
              <Select name="mode" defaultValue={mode} aria-label="Mandat" autoSubmit>
                {MODE_FILTER.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </Select>
              <Select name="status" defaultValue={status} aria-label="Statut" autoSubmit>
                {STATUS_FILTER.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </Select>
              <Link href={`/settlements?m=${month}`} className="button-ghost">Effacer</Link>
            </form>
          </div>
          {visible.length === 0 ? (
            <div className="panel-empty fin-empty"><p>Aucune ligne ne correspond aux filtres.</p><Link href={`/settlements?m=${month}`} className="button-outline">Effacer les filtres</Link></div>
          ) : (
            <div className="table-scroll">
              <table className="data-table fin-table">
                <thead><tr><th>Étudiant / contrat</th><th>Propriétaire</th><th>Gestion</th><th>Montant suivi</th><th>Part AlmaDwell</th><th>Solde à régler</th><th>Statut</th></tr></thead>
                <tbody>
                  {visible.map((line) => (
                    <tr key={line.id} aria-current={selected?.id === line.id ? "true" : undefined}>
                      <td><Link href={link(line)} scroll={false} className="row-link"><strong>{line.student}</strong></Link><small className="mono">{line.leaseRef}</small></td>
                      <td><strong>{line.landlord}</strong><small>{line.unit}</small></td>
                      <td><span className={`fin-mode ${line.mode}`}>{line.mode === "delegated" ? "Mandat AlmaDwell" : "Propriétaire direct"}</span></td>
                      <td className="nowrap"><strong>{tnd(line.received)}</strong><small>{line.mode === "delegated" ? "encaissé AlmaDwell" : "déclaré propriétaire"}</small></td>
                      <td className="nowrap"><strong>{line.fullyPaid ? tnd(line.share) : "—"}</strong></td>
                      <td className="nowrap"><strong>{line.fullyPaid ? tnd(line.balance) : "—"}</strong><small>{line.mode === "delegated" ? "propriétaire" : "AlmaDwell"}</small></td>
                      <td><Pill status={SPLIT_STATUS[line.splitStatus]} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <footer className="fin-table-foot"><span>{visible.length} écriture{visible.length > 1 ? "s" : ""} visible{visible.length > 1 ? "s" : ""}</span><span>Montants en TND</span></footer>
        </section>

        <SplitDetail line={selected} canManage={canManage} today={today} returnTo={selected ? link(selected) : `/settlements?m=${month}`}
          notes={events.filter((event) => event.action.startsWith("Litige")).map((event) => ({ at: event.created_at.slice(0, 10), text: event.note ?? "" }))} />
      </div>
    </div>
  );
}

function SplitDetail({ line, canManage, today, returnTo, notes }: { line: MonthLine | null; canManage: boolean; today: string; returnTo: string; notes: { at: string; text: string }[] }) {
  if (!line) return <section className="panel fin-detail" aria-label="Détail du reversement"><p className="panel-empty">Sélectionnez une écriture pour consulter sa répartition.</p></section>;
  const nestora = line.mode === "delegated";
  const ready = line.fullyPaid && !line.dispute;
  const code = lineCode("REP", line);
  const base = { id: line.id, landlord: line.landlord, leaseRef: line.leaseRef, month: monthName(line.month), code, balance: line.balance, returnTo };
  const terms = `${pct.format(line.rate)} % de la base propriétaire (${tnd(line.ownerNet)})`;

  return (
    <section className="panel fin-detail" aria-label="Détail du reversement">
      <header className="fin-detail-head">
        <div>
          <small className="fin-eyebrow">Détail de la répartition</small>
          <h3>{line.landlord}</h3>
          <p className="mono">{code} · {line.leaseRef}</p>
        </div>
        <Pill status={SPLIT_STATUS[line.splitStatus]} />
      </header>
      <div className="fin-person">
        <div><strong>{line.student}</strong><small>{line.unit} · {monthName(line.month)}</small></div>
        <span className={`fin-mode ${line.mode}`}>{nestora ? "Mandat AlmaDwell" : "Propriétaire direct"}</span>
      </div>
      <dl className="fin-tiles two">
        <div><dt>{nestora ? "Loyer reçu par AlmaDwell" : "Loyer déclaré par propriétaire"}</dt><dd>{tnd(line.received)}</dd></div>
        <div><dt>Loyer contractuel étudiant</dt><dd>{tnd(line.rent)}</dd></div>
      </dl>

      <div className="fin-split-card">
        <h4>Répartition selon le mandat</h4>
        <dl>
          <div><dt>Conditions commerciales</dt><dd>{terms}</dd></div>
          <div><dt>Part AlmaDwell</dt><dd>{ready ? tnd(line.share) : "En attente"}</dd></div>
          {nestora ? <div><dt>Loyer net du propriétaire</dt><dd>{ready ? tnd(line.ownerNet) : "En attente"}</dd></div> : <div><dt>Montant détenu par AlmaDwell</dt><dd>0 TND</dd></div>}
          <div><dt>{nestora ? "Déjà versé au propriétaire" : "Commissions déjà reçues"}</dt><dd>{tnd(line.settled)}</dd></div>
          <div className="total"><dt>{nestora ? "À verser au propriétaire" : "Commission à percevoir"}</dt><dd>{ready ? tnd(line.balance) : "—"}</dd></div>
        </dl>
      </div>

      {!line.fullyPaid && (
        <div className="fin-wait">
          <strong>Répartition en attente</strong>
          <p>{nestora ? `Seulement ${tnd(line.received)} sur ${tnd(line.rent)} sont encaissés. Les fonds ne sont pas encore éligibles au reversement.`
            : "Le propriétaire n'a pas encore déclaré l'encaissement intégral du loyer. Aucune commission n'est exigible pour cette ligne."}</p>
        </div>
      )}

      {line.scheduledOn && line.balance > 0 && (
        <div className="fin-scheduled">
          <div><strong>Versement programmé</strong><span className="pill pill-info">{day2(line.scheduledOn)}</span></div>
          <p>Saisi par {line.scheduledBy ?? "l’équipe"}. Le statut « Réglé » ne sera attribué qu&apos;après enregistrement d&apos;un transfert réel.</p>
          {canManage && <CancelScheduleDialog base={base} />}
        </div>
      )}

      <div className="fin-section">
        <div className="fin-section-head"><h4>Mouvements enregistrés</h4></div>
        {line.settlements.length === 0 ? <p className="fin-empty-box">Aucun versement ou encaissement enregistré pour cette écriture.</p> : (
          <ul className="fin-moves">
            {line.settlements.map((item) => (
              <li key={item.id}>
                <div>
                  <strong>{nestora ? "Versement au propriétaire" : "Commission reçue"} · {tnd(item.amount)}</strong>
                  <small>{day2(item.paid_on)} · {item.method} · {item.reference}</small>
                  <small>Enregistré par {item.recorded_by_name ?? "—"}</small>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {canManage && (
        <div className="fin-actions">
          {ready && line.balance > 0 ? (
            nestora ? (
              <div className="fin-two-buttons">
                <ScheduleDialog base={base} today={today} disabled={Boolean(line.scheduledOn)} />
                <RecordSettlementDialog base={base} nestora today={today} />
              </div>
            ) : <RecordSettlementDialog base={base} nestora={false} today={today} />
          ) : (
            <button type="button" className="button-outline full-width" disabled>{line.fullyPaid && line.balance <= 0 && !line.dispute ? "Solde entièrement réglé" : "En attente de confirmation du loyer"}</button>
          )}
        </div>
      )}
      <p className="fin-help">
        {nestora ? "Le paiement du propriétaire exige une date, un montant, un mode de transfert et une référence." : "La commission n’est marquée reçue que si le versement à AlmaDwell est indépendamment vérifié."} Les montants reposent sur les conditions du mandat client.
      </p>
      <p className="fin-flow">{nestora ? `AlmaDwell → ${line.landlord}` : `${line.landlord} → AlmaDwell`}{line.dispute ? ` · Litige : ${line.dispute}` : ""}</p>
      {canManage && (
        <div className="fin-extra">
          {line.balance > 0 && <SettlementDueForm base={base} value={line.settlementDue} />}
          {(line.balance > 0 || line.dispute) && <DisputeDialog base={base} disputed={Boolean(line.dispute)} />}
        </div>
      )}
      {notes.length > 0 && (
        <ul className="fin-notes">{notes.map((note, index) => <li key={index}>{note.at} · {note.text}</li>)}</ul>
      )}
    </section>
  );
}
