import type { Metadata } from "next";
import { requireLandlord } from "@/lib/auth/landlord";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { loadLandlordRecords } from "@/lib/landlord-records";
import { LANDLORD_MODES, monthLabel } from "@/lib/landlord-shared";
import { FinanceKpis, StatementsTable, TablePanel } from "@/components/landlord/Records";
import { Select } from "@/components/admin/Select";

export const metadata: Metadata = { title: "Finances" };

// Client responsable: rent collected by the client, commission owed to AlmaDwell.
// Mandat complet: rent collected by AlmaDwell, management fee kept, net paid out to the client.
export default async function ClientFinancesPage({ searchParams }: PageProps<"/client/finances">) {
  const account = await requireLandlord();
  const admin = getSupabaseAdmin();
  const [records, settingsResult] = await Promise.all([
    loadLandlordRecords(admin, account.id),
    admin.from("app_settings").select("company_bank_name, company_rib").eq("id", true).maybeSingle(),
  ]);
  const settings = settingsResult.data as { company_bank_name: string; company_rib: string } | null;
  const info = LANDLORD_MODES[account.mode];
  const direct = account.mode === "direct";

  const query = await searchParams;
  const monthFilter = typeof query.month === "string" && /^\d{4}-\d{2}$/.test(query.month) ? query.month : "";
  const months = [...new Set(records.statements.map((row) => row.month.slice(0, 7)))];
  const shown = monthFilter ? records.statements.filter((row) => row.month.startsWith(monthFilter)) : records.statements;

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h2>Finances</h2>
          <p>{info.label} · AlmaDwell ajoute un pourcentage au prix payé par l’étudiant et retient un pourcentage sur ton prix saisi ; le net indiqué te revient.</p>
        </div>
      </div>

      <section className="panel finance-explainer">
        <strong>Comment ça marche</strong>
        <p>{info.rentFlow}</p>
        {direct ? (
          <p>
            Verse la part AlmaDwell chaque mois à AlmaDwell{settings?.company_rib ? <> sur le RIB <b className="mono">{settings.company_rib}</b>{settings.company_bank_name ? ` (${settings.company_bank_name})` : ""}</> : ""}, en indiquant la référence du contrat étudiant.
          </p>
        ) : (
          <p>
            Ton prix saisi est versé {account.rib ? <>sur ton RIB <b className="mono">{account.rib}</b>{account.bankName ? ` (${account.bankName})` : ""}</> : "sur ton RIB (à communiquer à ton conseiller AlmaDwell)"} une fois le loyer encaissé.
          </p>
        )}
      </section>

      <FinanceKpis mode={account.mode} statements={shown} audience="client" />

      {months.length > 1 && (
        <form className="table-filters finance-filter" role="search">
          <Select name="month" defaultValue={monthFilter} aria-label="Mois">
            <option value="">Tous les mois</option>
            {months.map((month) => <option key={month} value={month}>{monthLabel(`${month}-01`)}</option>)}
          </Select>
          <button type="submit" className="button-outline">Filtrer</button>
        </form>
      )}

      <TablePanel title="Relevés mensuels" hint={direct ? "Une ligne par loyer : la part AlmaDwell à verser et son statut." : "Une ligne par loyer : encaissement par AlmaDwell, part AlmaDwell et versement de ton prix saisi."}
        count={shown.length} empty="Aucun relevé pour le moment. Les lignes apparaissent chaque mois pour tes contrats étudiants en vigueur.">
        <StatementsTable statements={shown} />
      </TablePanel>
    </div>
  );
}
