import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";
import { getLandlord } from "@/lib/catalog";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { activeContract, loadLandlordRecords, studentContacts } from "@/lib/landlord-records";
import { LANDLORD_MODES } from "@/lib/landlord-shared";
import { ContractActions, ContractErrorNotice } from "@/components/landlord/TeamActions";
import { ContractSummary, ContractsTable, LeasesTable, ModePill, TablePanel } from "@/components/landlord/Records";
import { Flash } from "@/components/admin/Flash";
import { LandlordTabs } from "../../LandlordTabs";

export const metadata: Metadata = { title: "Contrats du client" };

// Read-and-act view of one client's contracts. New contracts are created from Contrats clients / Contrats étudiants.
export default async function LandlordContractsPage({ params, searchParams }: PageProps<"/landlords/[id]/contracts">) {
  const staff = await requireStaff("landlords");
  const { id } = await params;
  const landlord = await getLandlord(id);
  if (!landlord) notFound();
  const canManage = staff.permissions.includes("landlords.manage");
  const query = await searchParams;

  const records = await loadLandlordRecords(await createSupabaseServerClient(), landlord.id);
  // The team sees every detail; the client portal filters by type.
  const contacts = await studentContacts(records.leases.map((lease) => lease.student_id ?? ""), "direct");
  const current = activeContract(records.contracts);
  const mode = landlord.management_mode ?? "delegated";

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Clients · {landlord.reference}</p>
          <h2>Contrats de {landlord.full_name}</h2>
          <p>{LANDLORD_MODES[mode].summary}</p>
        </div>
        <ModePill mode={mode} />
      </div>
      <LandlordTabs id={landlord.id} current="contracts" />
      <Flash saved={query.saved} />
      <ContractErrorNotice error={query.error} />
      {records.missingTables && <p className="notice notice-error flash" role="alert">Contrats indisponibles : applique la migration 202611090006_landlord_management_modes.sql.</p>}

      <section className="panel table-panel">
        <header className="panel-header table-panel-header">
          <div>
            <h3>Contrat avec AlmaDwell</h3>
            <p>Le contrat en vigueur entre le client et AlmaDwell.</p>
          </div>
        </header>
        <ContractSummary contract={current} mode={mode} />
      </section>

      <TablePanel title="Historique des contrats AlmaDwell" hint="Tous les contrats signés avec ce client." count={records.contracts.length} empty="Aucun contrat enregistré.">
        <ContractsTable contracts={records.contracts}
          action={canManage ? (contract) => <ContractActions kind="client" landlordId={landlord.id} id={contract.id} status={contract.status} returnTo={`/landlords/${landlord.id}/contracts`} hasDocument={Boolean(contract.document_url)} /> : undefined} />
      </TablePanel>

      <TablePanel title="Contrats avec les étudiants" hint={`${LANDLORD_MODES[mode].signer}. Seuls les contrats « En vigueur » génèrent des lignes dans Finances.`}
        count={records.leases.length} empty="Aucun contrat étudiant.">
        <LeasesTable leases={records.leases} contacts={contacts}
          action={canManage ? (lease) => <ContractActions kind="lease" landlordId={landlord.id} id={lease.id} status={lease.status} returnTo={`/landlords/${landlord.id}/contracts`} hasDocument={Boolean(lease.document_url)} /> : undefined} />
      </TablePanel>
    </div>
  );
}
