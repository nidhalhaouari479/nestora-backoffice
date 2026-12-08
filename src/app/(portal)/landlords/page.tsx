import type { Metadata } from "next";
import Link from "next/link";
import { Plus, RotateCcw, Search } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { getLandlordSummary, listLandlords } from "@/lib/catalog";
import { LANDLORD_MODES } from "@/lib/landlord-shared";
import { Flash } from "@/components/admin/Flash";
import { Select } from "@/components/admin/Select";
import { RowActions, StatusPill, VerificationPill } from "./ClientRowControls";

export const metadata: Metadata = { title: "Clients" };

const AVATAR_TONES = ["teal", "blue", "sand", "rose", "violet"] as const;

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : parts[0]?.[1] ?? "")).toUpperCase() || "?";
}

// Same colour for a client on every visit.
function tone(reference: string) {
  let hash = 0;
  for (const char of reference) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export default async function LandlordsPage({ searchParams }: PageProps<"/landlords">) {
  const staff = await requireStaff("landlords");
  const params = await searchParams;
  const read = (key: string, fallback = "") => (typeof params[key] === "string" ? (params[key] as string) : fallback);
  const q = read("q");
  const status = read("status", "all");
  const type = read("type", "all");
  const [landlords, summary] = await Promise.all([listLandlords({ q, status, type }), getLandlordSummary()]);
  const canManage = staff.permissions.includes("landlords.manage");
  const filtered = Boolean(q) || status !== "all" || type !== "all";

  const chips = [
    { value: summary.total, label: `client${summary.total > 1 ? "s" : ""} enregistré${summary.total > 1 ? "s" : ""}`, tone: "" },
    { value: summary.active, label: `actif${summary.active > 1 ? "s" : ""}`, tone: "is-teal" },
    { value: summary.delegated, label: LANDLORD_MODES.delegated.short.toLowerCase(), tone: "" },
    { value: summary.direct, label: `client${summary.direct > 1 ? "s" : ""} responsable${summary.direct > 1 ? "s" : ""}`, tone: "" },
  ];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Offre</p>
          <h2>Clients</h2>
          <p>Les propriétaires qui confient leurs logements à AlmaDwell. Retrouvez leurs informations, leur type de gestion et les accès à leurs dossiers.</p>
        </div>
        {canManage && <div className="page-actions"><Link href="/landlords/new" className="button-dark"><Plus size={16} aria-hidden="true" />Nouveau client</Link></div>}
      </div>

      <ul className="summary-chips" aria-label="Résumé">
        {chips.map((chip) => <li key={chip.label} className={chip.tone}><strong>{chip.value}</strong> {chip.label}</li>)}
      </ul>

      <Flash saved={params.saved} />

      <section className="panel table-panel">
        <form className="table-filters" role="search">
          <label className="filter-search wide">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Rechercher</span>
            <input name="q" defaultValue={q} placeholder="Nom, téléphone, email ou référence" />
          </label>
          <Select name="status" defaultValue={status} aria-label="Statut" autoSubmit>
            <option value="all">Tous les statuts</option>
            <option value="active">Actifs</option>
            <option value="inactive">Inactifs</option>
          </Select>
          <Select name="type" defaultValue={type} aria-label="Type de gestion" autoSubmit>
            <option value="all">Tous les types</option>
            <option value="delegated">{LANDLORD_MODES.delegated.short}</option>
            <option value="direct">{LANDLORD_MODES.direct.label}</option>
          </Select>
          <Link href="/landlords" className="button-outline filter-reset" aria-disabled={!filtered}><RotateCcw size={15} aria-hidden="true" />Réinitialiser</Link>
          <span className="filter-count">{landlords.length} résultat{landlords.length > 1 ? "s" : ""}</span>
        </form>

        {landlords.length === 0 ? (
          <p className="panel-empty">{filtered ? "Aucun client ne correspond à ces filtres." : "Aucun client pour le moment. Ajoute le premier propriétaire."}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table clients-table">
              <thead>
                <tr><th>Référence</th><th>Client</th><th>Type de gestion</th><th>Téléphone / Email</th><th>Maisons</th><th>Statut</th><th>Vérification</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {landlords.map((landlord) => {
                  const mode = landlord.management_mode ?? "delegated";
                  return (
                    <tr key={landlord.id}>
                      <td className="mono">{landlord.reference}</td>
                      <td>
                        <span className="client-cell">
                          <span className={`client-avatar tone-${tone(landlord.reference)}`} aria-hidden="true">{initials(landlord.full_name)}</span>
                          <span><strong>{landlord.full_name}</strong><small>{landlord.company_name || "Particulier"}</small></span>
                        </span>
                      </td>
                      <td><span className={`pill ${mode === "direct" ? "pill-neutral" : "pill-info"}`}>{mode === "direct" ? LANDLORD_MODES.direct.label : LANDLORD_MODES.delegated.short}</span></td>
                      <td className="nowrap">{landlord.phone || "—"}<small>{landlord.email ?? "—"}</small></td>
                      <td><Link href={`/properties?landlord=${landlord.id}`} className="count-box" title="Voir ses maisons">{landlord.listings[0]?.count ?? 0}</Link></td>
                      <td><StatusPill id={landlord.id} active={landlord.is_active} editable={canManage} /></td>
                      <td><VerificationPill id={landlord.id} status={landlord.verification_status ?? "pending"} editable={canManage} /></td>
                      <td><RowActions id={landlord.id} canManage={canManage} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {canManage && <p className="form-hint">Astuce : clique sur le statut pour activer / désactiver un client, et sur la vérification pour passer à l’état suivant (Approuvé → À vérifier → Refusé).</p>}
    </div>
  );
}
