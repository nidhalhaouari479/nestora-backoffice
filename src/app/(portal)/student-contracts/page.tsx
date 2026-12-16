import type { Metadata } from "next";
import Link from "next/link";
import { FileText, KeyRound, Plus, Search } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getClientCommissionPct, getListingMarkupPct } from "@/lib/catalog";
import { todayInTunis } from "@/lib/calendar";
import { loadLandlordRecords } from "@/lib/landlord-records";
import { CONTRACT_STATUS, CONTRACT_STATUS_VALUES, dayLabel, money, periodLabel, type LandlordMode } from "@/lib/landlord-shared";
import { ModePill, Pill, TablePanel } from "@/components/landlord/Records";
import { ContractErrorNotice } from "@/components/landlord/TeamActions";
import { Flash } from "@/components/admin/Flash";
import { Select } from "@/components/admin/Select";
import { NewLeaseDialog, type LeaseCase, type LeaseHouse } from "../landlords/[id]/contracts/ContractForms";

export const metadata: Metadata = { title: "Contrats étudiants" };

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Every lease with a student, for every client.
export default async function StudentContractsPage({ searchParams }: PageProps<"/student-contracts">) {
  const staff = await requireStaff("student-contracts");
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q.trim() : "";
  const status = typeof query.status === "string" ? query.status : "all";
  const mode = typeof query.mode === "string" ? query.mode : "all";
  const canManage = staff.permissions.includes("landlords.manage");

  const supabase = await createSupabaseServerClient();
  const [records, housesResult, landlordsResult, markupPct, clientPct] = await Promise.all([
    loadLandlordRecords(supabase, null),
    canManage ? supabase.from("listings").select("*").not("landlord_id", "is", null).order("title") : Promise.resolve({ data: [] }),
    canManage ? supabase.from("landlords").select("id, full_name, management_mode, is_active") : Promise.resolve({ data: [] }),
    getListingMarkupPct(),
    getClientCommissionPct(),
  ]);
  // New lease: the team picks the house, its client follows. Only houses of active clients.
  const clients = new Map(((landlordsResult.data ?? []) as { id: string; full_name: string; management_mode: LandlordMode | null; is_active: boolean }[])
    .filter((landlord) => landlord.is_active).map((landlord) => [landlord.id, landlord]));
  const houses: LeaseHouse[] = ((housesResult.data ?? []) as (LeaseHouse & { landlord_id: string })[])
    .filter((house) => clients.has(house.landlord_id))
    .map((house) => {
      const client = clients.get(house.landlord_id)!;
      return { id: house.id, title: house.title, price_tnd: house.price_tnd, base_price_tnd: house.base_price_tnd, client: client.full_name, mode: client.management_mode ?? "delegated" };
    });
  const { data: caseRows } = houses.length
    ? await supabase.from("rental_cases").select("id, reference, student_name, listing_id, status").in("listing_id", houses.map((house) => house.id)).neq("status", "cancelled").order("created_at", { ascending: false })
    : { data: [] };
  const cases = (caseRows ?? []) as LeaseCase[];
  const term = normalize(q);
  const leases = records.leases.filter((lease) =>
    (status === "all" || lease.status === status)
    && (mode === "all" || lease.collected_by === mode)
    && (!term || normalize(`${lease.reference} ${lease.student_name} ${lease.student_phone} ${lease.listing_title} ${lease.landlord_name}`).includes(term)));
  const active = records.leases.filter((lease) => lease.status === "active");

  const kpis = [
    { tone: "green", label: "En vigueur", value: active.length, hint: `${money(active.reduce((sum, lease) => sum + lease.monthly_rent_tnd, 0))} de loyers / mois` },
    { tone: "yellow", label: "Clients responsables", value: active.filter((lease) => lease.collected_by === "direct").length, hint: "Loyer encaissé par le client" },
    { tone: "blue", label: "Mandat AlmaDwell", value: active.filter((lease) => lease.collected_by === "delegated").length, hint: "Loyer encaissé par AlmaDwell" },
    { tone: "sand", label: "Brouillons", value: records.leases.filter((lease) => lease.status === "draft").length, hint: "À finaliser et signer" },
  ];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Contrats & finances</p>
          <h2>Contrats étudiants</h2>
          <p>Tous les contrats de location signés avec les étudiants, pour tous les clients.</p>
        </div>
        <div className="page-actions">
          <Link href="/student-contracts/move-in" className="button-outline"><KeyRound size={16} aria-hidden="true" />Contrat & emménagement</Link>
          {canManage && (
            <NewLeaseDialog houses={houses} cases={cases} today={todayInTunis()} markupPct={markupPct} clientPct={clientPct} returnTo="/student-contracts"
              label={<><Plus size={16} aria-hidden="true" />Nouveau contrat</>} />
          )}
        </div>
      </div>
      <Flash saved={query.saved} />
      <ContractErrorNotice error={query.error} />
      {records.missingTables && <p className="notice notice-error flash" role="alert">Contrats indisponibles : applique la migration 202611090006_landlord_management_modes.sql.</p>}

      <ul className="kpi-grid kpi-4">
        {kpis.map((kpi) => <li key={kpi.label} className={`kpi kpi-${kpi.tone}`}><p>{kpi.label}</p><strong>{kpi.value}</strong><small>{kpi.hint}</small></li>)}
      </ul>

      <section className="panel table-panel">
        <form className="table-filters" role="search">
          <label className="filter-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Rechercher</span>
            <input name="q" defaultValue={q} placeholder="Étudiant, téléphone, maison, client ou référence" />
          </label>
          <Select name="status" defaultValue={status} aria-label="Statut">
            <option value="all">Tous les statuts</option>
            {CONTRACT_STATUS_VALUES.map((value) => <option key={value} value={value}>{CONTRACT_STATUS[value].label}</option>)}
          </Select>
          <Select name="mode" defaultValue={mode} aria-label="Type de client">
            <option value="all">Tous les types</option>
            <option value="direct">Client responsable</option>
            <option value="delegated">Mandat AlmaDwell</option>
          </Select>
          <button type="submit" className="button-outline">Filtrer</button>
        </form>
      </section>

      <TablePanel title="Contrats" hint="Ouvre un contrat pour changer son statut, joindre le document signé ou suivre l’emménagement." count={leases.length}
        empty={q || status !== "all" || mode !== "all" ? "Aucun contrat ne correspond à ces filtres." : "Aucun contrat étudiant pour le moment."}>
        <table className="data-table lease-table">
          <thead><tr><th>Référence</th><th>Étudiant</th><th>Maison</th><th>Client</th><th>Loyer étudiant</th><th>Période</th><th>Document</th><th>Statut</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {leases.map((lease) => (
              <tr key={lease.id}>
                <td className="mono"><Link href={`/student-contracts/${lease.id}`} className="text-link">{lease.reference}</Link></td>
                <td><strong>{lease.student_name}</strong><small>{lease.student_phone}</small></td>
                <td>{lease.listing_title}</td>
                <td><strong>{lease.landlord_name ?? "Client"}</strong><ModePill mode={lease.collected_by} /></td>
                <td className="nowrap">{money(lease.monthly_rent_tnd)}<small>/ mois</small></td>
                <td className="nowrap">{lease.end_date ? <>{dayLabel(lease.start_date)}<small>→ {dayLabel(lease.end_date)}</small></> : periodLabel(lease.start_date, null)}</td>
                <td>{lease.document_url ? <span className="pill pill-neutral" title="PDF / pièce jointe"><FileText size={12} aria-hidden="true" />Joint</span> : <span className="muted">Aucun</span>}</td>
                <td><Pill status={CONTRACT_STATUS[lease.status]} /></td>
                <td className="table-actions"><Link href={`/student-contracts/${lease.id}`} className="button-outline button-small" aria-label={`Ouvrir le contrat ${lease.reference}`}>Ouvrir</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablePanel>
    </div>
  );
}
