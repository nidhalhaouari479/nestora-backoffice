import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listLandlords } from "@/lib/catalog";
import { todayInTunis } from "@/lib/calendar";
import { loadLandlordRecords } from "@/lib/landlord-records";
import { LANDLORD_MODES, money, monthLabel, statementTotals, type LandlordMode } from "@/lib/landlord-shared";
import { generateStatementsAction } from "@/app/(portal)/landlords/records-actions";
import { Flash } from "@/components/admin/Flash";
import { FinanceKpis, StatementsTable, TablePanel } from "./Records";
import { StatementStepForm } from "./TeamActions";
import { Select } from "@/components/admin/Select";

type Query = Record<string, string | string[] | undefined>;

const ERRORS: Record<string, string> = {
  month: "Choisis un mois.",
  generate: "Génération impossible : vérifie ta permission « finances clients » et la migration 202611090006.",
};

// Finances of every client of one type: /finance-direct (client responsable) and /finance-delegated (mandat Nestora).
export async function ModeFinancePage({ mode, query, canManage }: { mode: LandlordMode; query: Query; canManage: boolean }) {
  const path = mode === "direct" ? "/finance-direct" : "/finance-delegated";
  const info = LANDLORD_MODES[mode];
  const direct = mode === "direct";
  const [records, landlords] = await Promise.all([
    loadLandlordRecords(await createSupabaseServerClient(), null, { mode }),
    listLandlords(),
  ]);

  const monthFilter = typeof query.month === "string" && /^\d{4}-\d{2}$/.test(query.month) ? query.month : "";
  const statusFilter = typeof query.status === "string" ? query.status : "open";
  const months = [...new Set(records.statements.map((row) => row.month.slice(0, 7)))];
  const inMonth = monthFilter ? records.statements.filter((row) => row.month.startsWith(monthFilter)) : records.statements;
  const shown = inMonth.filter((row) => statusFilter === "all" || (statusFilter === "open" ? row.status !== "settled" : row.status === statusFilter));
  const generated = typeof query.generated === "string" ? Number(query.generated) : null;
  const error = typeof query.error === "string" ? ERRORS[query.error] : null;
  const returnTo = `${path}?${new URLSearchParams({ month: monthFilter, status: statusFilter }).toString()}`;

  // One line per client of this type (current type), with their totals on the selected month(s).
  const clients = landlords.filter((landlord) => (landlord.management_mode ?? "delegated") === mode || inMonth.some((row) => row.landlord_id === landlord.id));
  const perClient = clients.map((landlord) => ({ landlord, rows: inMonth.filter((row) => row.landlord_id === landlord.id) }))
    .map(({ landlord, rows }) => ({ landlord, rows, totals: statementTotals(rows) }))
    .sort((a, b) => (direct ? b.totals.commissionDue - a.totals.commissionDue : b.totals.toPayOut - a.totals.toPayOut) || a.landlord.full_name.localeCompare(b.landlord.full_name));

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Contrats & finances</p>
          <h2>{direct ? "Finances · clients responsables" : "Finances · mandat Nestora"}</h2>
          <p>{info.rentFlow}</p>
        </div>
        {canManage && (
          <form action={generateStatementsAction} className="table-filters">
            <input type="hidden" name="landlord_id" value="" />
            <input type="hidden" name="return_to" value={path} />
            <label className="sr-only" htmlFor="gen-month">Mois à générer</label>
            <input id="gen-month" name="month" type="month" defaultValue={todayInTunis().slice(0, 7)} required className="month-input" />
            <button type="submit" className="button-dark">Générer le mois</button>
          </form>
        )}
      </div>
      <Flash saved={query.saved} />
      {records.missingTables && <p className="notice notice-error flash" role="alert">Finances indisponibles : applique la migration 202611090006_landlord_management_modes.sql.</p>}
      {error && <p className="notice notice-error flash" role="alert">{error}</p>}
      {generated !== null && !error && (
        <p className="notice notice-info flash" role="status">
          {generated > 0 ? `${generated} ligne${generated > 1 ? "s" : ""} créée${generated > 1 ? "s" : ""} (tous types de clients)` : "Aucune nouvelle ligne : le mois était déjà généré ou aucun contrat étudiant n’est en vigueur"}{monthFilter ? ` pour ${monthLabel(`${monthFilter}-01`)}` : ""}.
        </p>
      )}

      <FinanceKpis mode={mode} statements={inMonth} audience="team" />

      <section className="panel table-panel">
        <form className="table-filters" role="search">
          <Select name="month" defaultValue={monthFilter} aria-label="Mois">
            <option value="">Tous les mois</option>
            {months.map((month) => <option key={month} value={month}>{monthLabel(`${month}-01`)}</option>)}
          </Select>
          <Select name="status" defaultValue={statusFilter} aria-label="Statut">
            <option value="open">À traiter</option>
            <option value="all">Toutes les lignes</option>
            <option value="due">{direct ? "Commission à payer" : "Loyer attendu"}</option>
            {!direct && <option value="collected">Encaissé, à verser</option>}
            <option value="settled">{direct ? "Commission payée" : "Versé au client"}</option>
          </Select>
          <button type="submit" className="button-outline">Filtrer</button>
        </form>
      </section>

      <TablePanel title="Par client" hint={direct ? "La part Nestora que chaque client doit verser." : "Le prix saisi que Nestora doit verser à chaque client."} count={perClient.length} empty="Aucun client de ce type.">
        <table className="data-table">
          <thead>
            <tr>
              <th>Client</th>
              {direct
                ? <><th>Loyers encaissés par le client</th><th>Part Nestora</th><th>À recevoir</th><th>Reçue</th></>
                : <><th>RIB du client</th><th>Loyers attendus</th><th>Part Nestora</th><th>À verser</th><th>Versé</th></>}
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {perClient.map(({ landlord, rows, totals }) => (
              <tr key={landlord.id}>
                <td><strong>{landlord.full_name}</strong><small>{rows.length} ligne{rows.length > 1 ? "s" : ""}</small></td>
                {direct ? (
                  <>
                    <td className="nowrap">{money(totals.rent)}</td>
                    <td className="nowrap">{money(totals.commission)}</td>
                    <td className="nowrap"><strong>{money(totals.commissionDue)}</strong></td>
                    <td className="nowrap">{money(totals.commissionPaid)}</td>
                  </>
                ) : (
                  <>
                    <td>{landlord.rib ? <span className="mono">{landlord.rib}</span> : <span className="pill pill-danger">RIB manquant</span>}{landlord.bank_name && <small>{landlord.bank_name}</small>}</td>
                    <td className="nowrap">{money(totals.rentAwaited)}</td>
                    <td className="nowrap">{money(totals.commission)}</td>
                    <td className="nowrap"><strong>{money(totals.toPayOut)}</strong></td>
                    <td className="nowrap">{money(totals.paidOut)}</td>
                  </>
                )}
                <td className="table-actions"><Link href={`/landlords/${landlord.id}/finances`} className="table-link">Détail</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablePanel>

      <TablePanel title="Relevés mensuels" hint="Part Nestora = loyer étudiant (prix affiché) − loyer saisi du propriétaire. Montants figés à la génération." count={shown.length}
        empty="Aucune ligne pour ce filtre. Génère le mois une fois les contrats étudiants « En vigueur ».">
        <StatementsTable statements={shown} showClient action={canManage ? (row) => <StatementStepForm row={row} returnTo={returnTo} /> : undefined} />
      </TablePanel>
    </div>
  );
}
