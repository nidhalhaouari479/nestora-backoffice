import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/session";
import { getClientCommissionPct, getLandlord, getListingMarkupPct } from "@/lib/catalog";
import { todayInTunis } from "@/lib/calendar";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { activeContract, loadLandlordRecords, studentContacts } from "@/lib/landlord-records";
import { LANDLORD_MODES } from "@/lib/landlord-shared";
import { ContractActions, ContractErrorNotice } from "@/components/landlord/TeamActions";
import { ContractSummary, ContractsTable, LeasesTable, ModePill, TablePanel } from "@/components/landlord/Records";
import { Flash } from "@/components/admin/Flash";
import { LandlordTabs } from "../../LandlordTabs";
import { NewContractForm, NewLeaseForm, type LeaseCase, type LeaseHouse } from "./ContractForms";

export const metadata: Metadata = { title: "Contrats du client" };

export default async function LandlordContractsPage({ params, searchParams }: PageProps<"/landlords/[id]/contracts">) {
  const staff = await requireStaff("landlords");
  const { id } = await params;
  const landlord = await getLandlord(id);
  if (!landlord) notFound();
  const canManage = staff.permissions.includes("landlords.manage");
  const query = await searchParams;

  const supabase = await createSupabaseServerClient();
  const [records, housesResult, markupPct] = await Promise.all([
    loadLandlordRecords(supabase, landlord.id),
    supabase.from("listings").select("*").eq("landlord_id", landlord.id).order("title"),
    getListingMarkupPct(),
  ]);
  const houses = (housesResult.data ?? []) as LeaseHouse[];
  const { data: caseRows } = houses.length
    ? await supabase.from("rental_cases").select("id, reference, student_name, listing_id, status").in("listing_id", houses.map((house) => house.id)).neq("status", "cancelled").order("created_at", { ascending: false })
    : { data: [] };
  const cases = (caseRows ?? []) as LeaseCase[];
  // The team sees every detail; the client portal filters by type.
  const contacts = await studentContacts(records.leases.map((lease) => lease.student_id ?? ""), "direct");
  const current = activeContract(records.contracts);
  const mode = landlord.management_mode ?? "delegated";
  const today = todayInTunis();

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
      {canManage && <NewContractForm landlordId={landlord.id} mode={mode} markupPct={markupPct} clientPct={await getClientCommissionPct()} today={today} />}

      <TablePanel title="Contrats avec les étudiants" hint={`${LANDLORD_MODES[mode].signer}. Seuls les contrats « En vigueur » génèrent des lignes dans Finances.`}
        count={records.leases.length} empty="Aucun contrat étudiant.">
        <LeasesTable leases={records.leases} contacts={contacts}
          action={canManage ? (lease) => <ContractActions kind="lease" landlordId={landlord.id} id={lease.id} status={lease.status} returnTo={`/landlords/${landlord.id}/contracts`} hasDocument={Boolean(lease.document_url)} /> : undefined} />
      </TablePanel>
      {canManage && <NewLeaseForm landlordId={landlord.id} mode={mode} houses={houses} cases={cases} today={today} markupPct={markupPct} clientPct={await getClientCommissionPct()} />}
    </div>
  );
}
