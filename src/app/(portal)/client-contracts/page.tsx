import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { listLandlords } from "@/lib/catalog";
import { loadLandlordRecords } from "@/lib/landlord-records";
import { CONTRACT_STATUS, CONTRACT_STATUS_VALUES } from "@/lib/landlord-shared";
import { ContractsTable, ModePill, TablePanel } from "@/components/landlord/Records";
import { ContractActions, ContractErrorNotice } from "@/components/landlord/TeamActions";
import { Flash } from "@/components/admin/Flash";
import { Select } from "@/components/admin/Select";

export const metadata: Metadata = { title: "Contrats clients" };

// Every contract between a client and Nestora, and the active clients still without a contract in force.
export default async function ClientContractsPage({ searchParams }: PageProps<"/client-contracts">) {
  const staff = await requireStaff("client-contracts");
  const query = await searchParams;
  const status = typeof query.status === "string" ? query.status : "all";
  const mode = typeof query.mode === "string" ? query.mode : "all";
  const canManage = staff.permissions.includes("landlords.manage");

  const [records, landlords] = await Promise.all([loadLandlordRecords(await createSupabaseServerClient(), null), listLandlords({ status: "active" })]);
  const contracts = records.contracts.filter((contract) => (status === "all" || contract.status === status) && (mode === "all" || contract.management_mode === mode));
  const withActive = new Set(records.contracts.filter((contract) => contract.status === "active").map((contract) => contract.landlord_id));
  const missing = landlords.filter((landlord) => !withActive.has(landlord.id));
  const active = records.contracts.filter((contract) => contract.status === "active");
  const direct = active.filter((contract) => contract.management_mode === "direct");
  const delegated = active.filter((contract) => contract.management_mode === "delegated");
  const returnTo = `/client-contracts?${new URLSearchParams({ status, mode }).toString()}`;

  const kpis = [
    { tone: "green", label: "Contrats en vigueur", value: active.length, hint: `${landlords.length} clients actifs` },
    { tone: "yellow", label: "Clients responsables", value: direct.length, hint: "Encaissent le loyer, versent la part Nestora" },
    { tone: "blue", label: "Mandat Nestora", value: delegated.length, hint: "Nestora encaisse et verse le prix saisi" },
    { tone: "pink", label: "Sans contrat", value: missing.length, hint: missing.length ? "Contrat à signer" : "Tous les clients sont couverts" },
  ];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Contrats & finances</p>
          <h2>Contrats clients</h2>
          <p>Les contrats signés entre les propriétaires et Nestora : type de gestion, pourcentage et période.</p>
        </div>
      </div>
      <Flash saved={query.saved} />
      <ContractErrorNotice error={query.error} />
      {records.missingTables && <p className="notice notice-error flash" role="alert">Contrats indisponibles : applique la migration 202611090006_landlord_management_modes.sql.</p>}

      <ul className="kpi-grid kpi-4">
        {kpis.map((kpi) => <li key={kpi.label} className={`kpi kpi-${kpi.tone}`}><p>{kpi.label}</p><strong>{kpi.value}</strong><small>{kpi.hint}</small></li>)}
      </ul>

      {missing.length > 0 && (
        <TablePanel title="Clients sans contrat en vigueur" hint="Crée leur contrat depuis la page Contrats du client." count={missing.length} empty="">
          <table className="data-table">
            <thead><tr><th>Client</th><th>Type</th><th>Maisons</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {missing.map((landlord) => (
                <tr key={landlord.id}>
                  <td><strong>{landlord.full_name}</strong><small className="mono">{landlord.reference}</small></td>
                  <td><ModePill mode={landlord.management_mode ?? "delegated"} /></td>
                  <td>{landlord.listings[0]?.count ?? 0}</td>
                  <td className="table-actions"><Link href={`/landlords/${landlord.id}/contracts`} className="table-link">{canManage ? "Créer le contrat" : "Voir"}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TablePanel>
      )}

      <section className="panel table-panel">
        <form className="table-filters" role="search">
          <Select name="status" defaultValue={status} aria-label="Statut">
            <option value="all">Tous les statuts</option>
            {CONTRACT_STATUS_VALUES.map((value) => <option key={value} value={value}>{CONTRACT_STATUS[value].label}</option>)}
          </Select>
          <Select name="mode" defaultValue={mode} aria-label="Type de client">
            <option value="all">Tous les types</option>
            <option value="direct">Client responsable</option>
            <option value="delegated">Mandat Nestora</option>
          </Select>
          <button type="submit" className="button-outline">Filtrer</button>
        </form>
      </section>

      <TablePanel title="Contrats" hint="Un seul contrat en vigueur par client : en activer un termine le précédent." count={contracts.length}
        empty={status !== "all" || mode !== "all" ? "Aucun contrat ne correspond à ces filtres." : "Aucun contrat client pour le moment."}>
        <ContractsTable contracts={contracts} showClient
          action={canManage ? (contract) => <ContractActions kind="client" landlordId={contract.landlord_id} id={contract.id} status={contract.status} returnTo={returnTo} hasDocument={Boolean(contract.document_url)} /> : undefined} />
      </TablePanel>
    </div>
  );
}
