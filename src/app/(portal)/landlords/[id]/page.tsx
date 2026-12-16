import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { House, PenLine } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { getLandlord } from "@/lib/catalog";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { activeContract, loadLandlordRecords } from "@/lib/landlord-records";
import { LANDLORD_MODES } from "@/lib/landlord-shared";
import { ModePill, Pill } from "@/components/landlord/Records";
import { Flash } from "@/components/admin/Flash";
import { LandlordTabs } from "../LandlordTabs";

export const metadata: Metadata = { title: "Fiche client" };

const VERIFICATION = {
  approved: { label: "Approuvé", tone: "success" },
  pending: { label: "À vérifier", tone: "warning" },
  rejected: { label: "Refusé", tone: "danger" },
} as const;

// Only the last 4 digits: the full RIB stays on the edit form.
function maskRib(rib: string | null) {
  const digits = (rib ?? "").replace(/\s/g, "");
  return digits ? `•••• •••• •••• ${digits.slice(-4)}` : "Non renseigné";
}

// Read-only client record ("Voir la fiche"). Editing lives on /landlords/[id]/edit.
export default async function LandlordProfilePage({ params, searchParams }: PageProps<"/landlords/[id]">) {
  const staff = await requireStaff("landlords");
  const { id } = await params;
  const query = await searchParams;
  const supabase = await createSupabaseServerClient();
  const [landlord, records, houses] = await Promise.all([
    getLandlord(id),
    loadLandlordRecords(supabase, id),
    supabase.from("listings").select("id, title").eq("landlord_id", id).order("title"),
  ]);
  if (!landlord) notFound();

  const canManage = staff.permissions.includes("landlords.manage");
  const mode = landlord.management_mode ?? "delegated";
  const info = LANDLORD_MODES[mode];
  const contract = activeContract(records.contracts);
  const houseList = (houses.data ?? []) as { id: string; title: string }[];

  const identity: [string, string][] = [
    ["Nom complet", landlord.full_name],
    ["Société / activité", landlord.company_name ?? "—"],
    ["Téléphone", landlord.phone],
    ["Email", landlord.email ?? "—"],
    ["CIN / identifiant", landlord.national_id ?? "—"],
    ["Matricule fiscal", landlord.tax_id ?? "—"],
    ["Adresse", landlord.address ?? "—"],
  ];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Clients · {landlord.reference}</p>
          <h2 className="heading-with-pill">
            {landlord.full_name}
            <ModePill mode={mode} />
            <span className={`pill ${landlord.is_active ? "pill-success" : "pill-neutral"}`}>{landlord.is_active ? "Actif" : "Inactif"}</span>
            <Pill status={VERIFICATION[landlord.verification_status ?? "pending"]} />
          </h2>
          <p>{landlord.company_name || "Propriétaire"} · {landlord.address || "Adresse non renseignée"}</p>
        </div>
        <div className="page-actions">
          <Link href={`/properties?landlord=${landlord.id}`} className="button-outline"><House size={16} aria-hidden="true" />Voir ses maisons</Link>
          {canManage && <Link href={`/landlords/${landlord.id}/edit`} className="button-dark"><PenLine size={16} aria-hidden="true" />Modifier la fiche</Link>}
        </div>
      </div>
      <LandlordTabs id={landlord.id} current="profile" />
      <Flash saved={query.saved} />

      <div className="panel-grid">
        <div className="panel-stack">
          <section className="panel table-panel">
            <header className="panel-header table-panel-header">
              <div><h3>Informations du client</h3><p>Coordonnées et informations associées au compte.</p></div>
            </header>
            <dl className="info-list">
              {identity.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
            <div className="panel-pad">
              <p className="detail-note"><span>Notes internes</span>{landlord.notes || "Aucune note interne enregistrée."}</p>
            </div>
          </section>

          <section className="panel">
            <header className="panel-header">
              <div><h3>Maisons associées</h3><p>{houseList.length} logement{houseList.length > 1 ? "s" : ""} lié{houseList.length > 1 ? "s" : ""} à ce client</p></div>
              <Link href={`/properties?landlord=${landlord.id}`}>Voir ses maisons</Link>
            </header>
            {houseList.length === 0 ? <p className="panel-empty">Aucun logement associé à ce client.</p> : (
              <dl className="aside-list">
                {houseList.map((house, index) => (
                  <div key={house.id}><dt>Maison {index + 1}</dt><dd><Link href={`/properties/${house.id}`} className="table-link">{house.title}</Link></dd></div>
                ))}
              </dl>
            )}
          </section>
        </div>

        <div className="panel-stack">
          <section className="panel">
            <header className="panel-header"><div><h3>Collaboration</h3><p>Mode de gestion et contrat commercial.</p></div></header>
            <dl className="aside-list">
              <div><dt>Mode de gestion</dt><dd>{info.label}</dd></div>
              <div><dt>Contrat client</dt><dd>{contract ? <Link href={`/client-contracts/${contract.id}`} className="table-link">{contract.reference}</Link> : "Aucun contrat en vigueur"}</dd></div>
              <div><dt>Portail client</dt><dd>{landlord.user_id ? "Accès activé" : "Accès non activé"}</dd></div>
            </dl>
            <Link href={`/landlords/${landlord.id}/contracts`} className="button-outline full-width">Voir les contrats</Link>
          </section>

          <section className="panel">
            <header className="panel-header"><div><h3>Informations bancaires</h3><p>Utilisées pour les règlements selon le mandat.</p></div></header>
            <dl className="aside-list">
              <div><dt>Banque</dt><dd>{landlord.bank_name || "Non renseignée"}</dd></div>
              <div><dt>RIB</dt><dd className="mono">{maskRib(landlord.rib)}</dd></div>
            </dl>
            <Link href={`/landlords/${landlord.id}/finances`} className="button-outline full-width">Voir les finances</Link>
          </section>
        </div>
      </div>
    </div>
  );
}
