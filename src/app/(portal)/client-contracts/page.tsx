import type { Metadata } from "next";
import Link from "next/link";
import { FileText, Plus, Search } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getClientCommissionPct, getListingMarkupPct, listLandlords } from "@/lib/catalog";
import { todayInTunis } from "@/lib/calendar";
import { loadLandlordRecords } from "@/lib/landlord-records";
import { CONTRACT_STATUS, dayLabel, rate } from "@/lib/landlord-shared";
import { ModePill, Pill, TablePanel } from "@/components/landlord/Records";
import { ContractErrorNotice } from "@/components/landlord/TeamActions";
import { ClientContractDialog, type ContractClientOption } from "@/components/landlord/ClientContractDialogs";
import { Flash } from "@/components/admin/Flash";
import { Select } from "@/components/admin/Select";

export const metadata: Metadata = { title: "Contrats clients" };

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Every contract between a client and AlmaDwell, and the active clients still without a contract in force.
export default async function ClientContractsPage({ searchParams }: PageProps<"/client-contracts">) {
  const staff = await requireStaff("client-contracts");
  const query = await searchParams;
  const tab = query.tab === "missing" ? "missing" : "all";
  const q = typeof query.q === "string" ? query.q.trim() : "";
  const status = typeof query.status === "string" ? query.status : "all";
  const mode = typeof query.mode === "string" ? query.mode : "all";
  const canManage = staff.permissions.includes("landlords.manage");

  const [records, landlords, markupPct] = await Promise.all([
    loadLandlordRecords(await createSupabaseServerClient(), null), listLandlords({ status: "active" }), getListingMarkupPct(),
  ]);
  const clientPct = await getClientCommissionPct();
  const term = normalize(q);
  const contracts = records.contracts.filter((contract) => (status === "all" || contract.status === status)
    && (mode === "all" || contract.management_mode === mode)
    && (!term || normalize(`${contract.reference} ${contract.landlord_name} ${contract.landlord_reference}`).includes(term)));
  const activeByClient = new Map(records.contracts.filter((contract) => contract.status === "active").map((contract) => [contract.landlord_id, contract.reference]));
  const missing = landlords.filter((landlord) => !activeByClient.has(landlord.id));
  const count = (value: string) => records.contracts.filter((contract) => contract.status === value).length;
  const clients: ContractClientOption[] = landlords.map((landlord) => ({
    id: landlord.id, name: landlord.full_name, reference: landlord.reference, mode: landlord.management_mode ?? "delegated", activeReference: activeByClient.get(landlord.id) ?? null,
  }));
  const today = todayInTunis();
  const tabHref = (value: string) => (value === "missing" ? "/client-contracts?tab=missing" : "/client-contracts");

  const kpis = [
    { tone: "green", label: "Contrats en vigueur", value: count("active"), hint: "Accords commerciaux actifs" },
    { tone: "yellow", label: "Brouillons", value: count("draft"), hint: "À finaliser ou à signer" },
    { tone: "blue", label: "Contrats terminés", value: count("ended"), hint: "Historique conservé" },
    { tone: "pink", label: "Clients sans contrat actif", value: missing.length, hint: missing.length ? "À examiner" : "Tous les clients sont couverts" },
  ];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Contrats & finances</p>
          <h2>Contrats clients</h2>
          <p>Accords commerciaux entre AlmaDwell et ses propriétaires : mandat, taux convenu, dates, signatures et documents.</p>
        </div>
        {canManage && clients.length > 0 && (
          <ClientContractDialog variant="create" clients={clients} markupPct={markupPct} clientPct={clientPct} today={today} label={<><Plus size={16} aria-hidden="true" />Nouveau contrat</>} buttonClass="button-dark" />
        )}
      </div>
      <Flash saved={query.saved} />
      <ContractErrorNotice error={query.error} />
      {records.missingTables && <p className="notice notice-error flash" role="alert">Contrats indisponibles : applique la migration 202611090006_landlord_management_modes.sql.</p>}

      <ul className="kpi-grid kpi-4">
        {kpis.map((kpi) => <li key={kpi.label} className={`kpi kpi-${kpi.tone}`}><p>{kpi.label}</p><strong>{kpi.value}</strong><small>{kpi.hint}</small></li>)}
      </ul>

      <nav className="tabs" aria-label="Vue des contrats">
        <Link href={tabHref("all")} className="tab" aria-current={tab === "all" ? "page" : undefined}>Tous les contrats <span className="tab-count">{records.contracts.length}</span></Link>
        <Link href={tabHref("missing")} className="tab" aria-current={tab === "missing" ? "page" : undefined}>Clients sans contrat actif <span className="tab-count">{missing.length}</span></Link>
      </nav>

      {tab === "missing" ? (
        <TablePanel title="Clients sans contrat en vigueur" hint="Clients actifs sans accord commercial en vigueur." count={missing.length} empty="Tous les clients ont un contrat actif.">
          <table className="data-table">
            <thead><tr><th>Client</th><th>Type</th><th>Maisons</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {missing.map((landlord) => (
                <tr key={landlord.id}>
                  <td><strong>{landlord.full_name}</strong><small className="mono">{landlord.reference}{landlord.company_name ? ` · ${landlord.company_name}` : ""}</small></td>
                  <td><ModePill mode={landlord.management_mode ?? "delegated"} /></td>
                  <td>{landlord.listings[0]?.count ?? 0}</td>
                  <td className="table-actions">
                    <span className="contract-actions">
                      <Link href={`/landlords/${landlord.id}`} className="button-outline">Voir le client</Link>
                      {canManage && <ClientContractDialog variant="create" clients={clients} defaultClientId={landlord.id} markupPct={markupPct} clientPct={clientPct} today={today} label="Créer contrat" buttonClass="button-dark" />}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TablePanel>
      ) : (
        <>
          <section className="panel table-panel">
            <form className="table-filters" role="search">
              <label className="filter-search">
                <Search size={16} aria-hidden="true" />
                <span className="sr-only">Rechercher</span>
                <input name="q" defaultValue={q} placeholder="Client, référence ou entreprise" />
              </label>
              <Select name="mode" defaultValue={mode} aria-label="Type de gestion">
                <option value="all">Tous les types</option>
                <option value="delegated">Mandat AlmaDwell</option>
                <option value="direct">Client responsable</option>
              </Select>
              <Select name="status" defaultValue={status} aria-label="Statut">
                <option value="all">Tous les statuts</option>
                <option value="active">En vigueur</option>
                <option value="draft">Brouillon</option>
                <option value="ended">Terminé</option>
                <option value="cancelled">Annulé</option>
              </Select>
              <button type="submit" className="button-outline">Filtrer</button>
            </form>
          </section>

          <TablePanel title="Contrats" hint="Un seul contrat en vigueur par client : en activer un termine le précédent." count={contracts.length}
            empty={q || status !== "all" || mode !== "all" ? "Aucun contrat ne correspond à ces filtres." : "Aucun contrat client pour le moment."}>
            <table className="data-table">
              <thead><tr><th>Référence</th><th>Client</th><th>Type</th><th>Part AlmaDwell</th><th>Prise d’effet</th><th>Signé le</th><th>Document</th><th>Statut</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {contracts.map((contract) => (
                  <tr key={contract.id}>
                    <td className="mono"><Link href={`/client-contracts/${contract.id}`} className="text-link">{contract.reference}</Link></td>
                    <td><strong>{contract.landlord_name}</strong><small className="mono">{contract.landlord_reference}</small></td>
                    <td><ModePill mode={contract.management_mode} /></td>
                    <td className="nowrap"><strong>+{rate(contract.commission_rate)}</strong><small>−{rate(contract.client_commission_rate ?? 0)} client</small></td>
                    <td className="nowrap">{dayLabel(contract.start_date)}</td>
                    <td className="nowrap">{dayLabel(contract.signed_on)}</td>
                    <td>{contract.document_url ? <span className="pill pill-neutral"><FileText size={12} aria-hidden="true" />PDF / pièce</span> : <span className="muted">Aucun</span>}</td>
                    <td><Pill status={CONTRACT_STATUS[contract.status]} /></td>
                    <td className="table-actions"><Link href={`/client-contracts/${contract.id}`} className="button-outline">Voir le contrat</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TablePanel>
        </>
      )}
      <p className="page-footnote">Les contrats clients sont distincts des contrats de location étudiants. Les règlements et reversements restent dans Finances.</p>
    </div>
  );
}
