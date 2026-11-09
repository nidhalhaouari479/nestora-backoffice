import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";
import { getLandlord } from "@/lib/catalog";
import { todayInTunis } from "@/lib/calendar";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadLandlordRecords } from "@/lib/landlord-records";
import { LANDLORD_MODES, monthLabel, nextStatementStep } from "@/lib/landlord-shared";
import { FinanceKpis, ModePill, StatementsTable, TablePanel } from "@/components/landlord/Records";
import { Flash } from "@/components/admin/Flash";
import { LandlordTabs } from "../../LandlordTabs";
import { advanceStatementAction, generateStatementsAction } from "../../records-actions";
import { Select } from "@/components/admin/Select";

export const metadata: Metadata = { title: "Finances du client" };

const ERRORS: Record<string, string> = {
  month: "Choisis un mois.",
  generate: "Génération impossible : vérifie ta permission « finances clients » et la migration 202611090006.",
};

export default async function LandlordFinancesPage({ params, searchParams }: PageProps<"/landlords/[id]/finances">) {
  const staff = await requireStaff("landlords");
  const { id } = await params;
  const query = await searchParams;
  const landlord = await getLandlord(id);
  if (!landlord) notFound();
  const canManage = staff.permissions.includes("landlord_finance.manage");

  const records = await loadLandlordRecords(await createSupabaseServerClient(), landlord.id);
  const mode = landlord.management_mode ?? "delegated";
  const info = LANDLORD_MODES[mode];
  const currentMonth = todayInTunis().slice(0, 7);
  const monthFilter = typeof query.month === "string" && /^\d{4}-\d{2}$/.test(query.month) ? query.month : "";
  const months = [...new Set(records.statements.map((row) => row.month.slice(0, 7)))];
  const shown = monthFilter ? records.statements.filter((row) => row.month.startsWith(monthFilter)) : records.statements;
  const generated = typeof query.generated === "string" ? Number(query.generated) : null;
  const error = typeof query.error === "string" ? ERRORS[query.error] : null;

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Clients · {landlord.reference}</p>
          <h2>Finances de {landlord.full_name}</h2>
          <p>{info.rentFlow}</p>
        </div>
        <ModePill mode={mode} />
      </div>
      <LandlordTabs id={landlord.id} current="finances" />
      <Flash saved={query.saved} />
      {records.missingTables && <p className="notice notice-error flash" role="alert">Finances indisponibles : applique la migration 202611090006_landlord_management_modes.sql.</p>}
      {error && <p className="notice notice-error flash" role="alert">{error}</p>}
      {generated !== null && !error && (
        <p className="notice notice-info flash" role="status">
          {generated > 0 ? `${generated} ligne${generated > 1 ? "s" : ""} créée${generated > 1 ? "s" : ""}` : "Aucune nouvelle ligne : le mois était déjà généré ou aucun contrat étudiant n’est en vigueur"}{monthFilter ? ` pour ${monthLabel(`${monthFilter}-01`)}` : ""}.
        </p>
      )}

      <FinanceKpis mode={mode} statements={shown} audience="team" />

      <section className="panel finance-toolbar">
        <form className="table-filters" role="search">
          <Select name="month" defaultValue={monthFilter} aria-label="Mois">
            <option value="">Tous les mois</option>
            {months.map((month) => <option key={month} value={month}>{monthLabel(`${month}-01`)}</option>)}
          </Select>
          <button type="submit" className="button-outline">Filtrer</button>
        </form>
        {canManage && (
          <form action={generateStatementsAction} className="table-filters">
            <input type="hidden" name="landlord_id" value={landlord.id} />
            <label className="sr-only" htmlFor="gen-month">Mois à générer</label>
            <input id="gen-month" name="month" type="month" defaultValue={currentMonth} required />
            <button type="submit" className="button-dark">Générer le mois</button>
          </form>
        )}
      </section>
      <p className="form-hint">
        Une ligne par contrat étudiant en vigueur et par mois. {mode === "direct"
          ? "Le client encaisse le loyer étudiant et doit la part Nestora (loyer étudiant − loyer saisi) : marque « Part Nestora reçue » quand il l’a payée."
          : `Nestora encaisse le loyer étudiant, garde sa part et verse le loyer saisi${landlord.rib ? ` sur le RIB ${landlord.rib}${landlord.bank_name ? ` (${landlord.bank_name})` : ""}` : ""}.`}
      </p>

      <TablePanel title="Relevés mensuels" hint="Montants figés au moment de la génération." count={shown.length} empty="Aucune ligne. Génère le mois en cours une fois les contrats étudiants « En vigueur ».">
        <StatementsTable statements={shown} action={canManage ? (row) => {
          const step = nextStatementStep(row.management_mode, row.status);
          if (!step) return <span className="muted">Terminé</span>;
          return (
            <form action={advanceStatementAction} className="inline-status-form">
              <input type="hidden" name="landlord_id" value={landlord.id} />
              <input type="hidden" name="id" value={row.id} />
              <input name="payment_reference" placeholder="Réf. virement" aria-label="Référence du virement (optionnel)" />
              <button type="submit" className="button-outline">{step.label}</button>
            </form>
          );
        } : undefined} />
      </TablePanel>
    </div>
  );
}
