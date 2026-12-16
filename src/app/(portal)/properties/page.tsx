import type { Metadata } from "next";
import Link from "next/link";
import { Eye, FileText, PenLine, Plus, Search, ShieldCheck } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { LISTING_STATUSES, listActiveLandlords, listFaculties, listListings, listingStatus, listingTypeLabel } from "@/lib/catalog";
import { LISTING_VERIFICATION } from "@/lib/catalog-shared";
import { CONTRACT_STATUS } from "@/lib/landlord-shared";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { signContractDocuments } from "@/lib/storage";
import { Flash } from "@/components/admin/Flash";
import { RowMenu } from "@/components/admin/RowMenu";
import { Select } from "@/components/admin/Select";

export const metadata: Metadata = { title: "Maisons" };

const MAX_FACULTY_TAGS = 2; // more faculties → « +N » tag (full list on hover)

function param(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

type HouseLease = { id: string; reference: string; listing_id: string; student_name: string; status: string; document_url: string | null };

// Students and contract files of each house: leases in draft or in force (ended / cancelled ones are left out).
async function leasesByHouse(listingIds: string[]) {
  const byHouse = new Map<string, HouseLease[]>();
  if (listingIds.length === 0) return byHouse;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("lease_contracts").select("id, reference, listing_id, student_name, status, document_path, document_url")
    .in("listing_id", listingIds).in("status", ["draft", "active"]).order("start_date", { ascending: false });
  const rows = (data ?? []) as (HouseLease & { document_path: string | null })[];
  const signed = await signContractDocuments(rows.map((row) => row.document_path ?? ""));
  for (const { document_path: path, ...row } of rows) {
    const lease = { ...row, document_url: path ? signed.get(path) ?? null : row.document_url };
    byHouse.set(row.listing_id, [...(byHouse.get(row.listing_id) ?? []), lease]);
  }
  return byHouse;
}

export default async function PropertiesPage({ searchParams }: PageProps<"/properties">) {
  const staff = await requireStaff("properties");
  const params = await searchParams;
  const filters = { q: param(params.q), status: param(params.status) || "all", landlord: param(params.landlord), faculty: param(params.faculty), verification: param(params.verification) };
  const canSeeLandlords = staff.permissions.includes("landlords.view");
  const [listings, landlords, faculties] = await Promise.all([
    listListings(filters),
    canSeeLandlords ? listActiveLandlords() : Promise.resolve([]),
    listFaculties(),
  ]);
  const leases = await leasesByHouse(listings.map((listing) => listing.id));
  const canManage = staff.permissions.includes("properties.manage");

  return (
    <div className="page page-fill">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Offre</p>
          <h2>Maisons</h2>
          <p>Chaque maison appartient à un client et est liée à une ou plusieurs facultés. Une maison se vérifie (5 contrôles) puis se publie depuis sa page « Vérification ».</p>
        </div>
        {canManage && <div className="page-actions"><Link href="/properties/new" className="button-dark"><Plus size={16} aria-hidden="true" />Nouvelle maison</Link></div>}
      </div>

      <Flash saved={params.saved} />

      <section className="panel table-panel">
        <form className="table-filters" role="search">
          <label className="filter-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Rechercher</span>
            <input name="q" defaultValue={filters.q} placeholder="Titre ou quartier" />
          </label>
          <Select name="status" defaultValue={filters.status} aria-label="Statut">
            <option value="all">Tous les statuts</option>
            {LISTING_STATUSES.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
          </Select>
          <Select name="verification" defaultValue={filters.verification} aria-label="Vérification">
            <option value="">Toutes les vérifications</option>
            {Object.entries(LISTING_VERIFICATION).map(([value, info]) => <option key={value} value={value}>Vérification : {info.label.toLowerCase()}</option>)}
          </Select>
          {canSeeLandlords && (
            <Select name="landlord" defaultValue={filters.landlord} aria-label="Client" searchable searchPlaceholder="Rechercher un client">
              <option value="">Tous les clients</option>
              {landlords.map((landlord) => <option key={landlord.id} value={landlord.id}>{landlord.full_name}</option>)}
            </Select>
          )}
          <Select name="faculty" defaultValue={filters.faculty} aria-label="Faculté">
            <option value="">Toutes les facultés</option>
            {faculties.map((faculty) => <option key={faculty.id} value={faculty.id}>{faculty.short_name ?? faculty.name}</option>)}
          </Select>
          <button type="submit" className="button-outline">Filtrer</button>
        </form>

        {listings.length === 0 ? (
          <p className="panel-empty">Aucune maison ne correspond à ces filtres.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table wide-table house-table">
              <thead>
                <tr><th>Maison</th><th>Client</th><th>Étudiants &amp; contrats</th><th>Facultés</th><th>Prix · places</th><th>Statut</th><th><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {listings.map((listing) => {
                  const cover = [...listing.listing_photos].sort((a, b) => a.sort_order - b.sort_order)[0];
                  const status = listingStatus(listing.status);
                  const verification = listing.verification_status ?? "pending";
                  const houseLeases = leases.get(listing.id) ?? [];
                  const faculties = listing.listing_universities.map((link) => ({ id: link.university_id, name: link.universities?.short_name ?? link.universities?.name ?? link.university_id }));
                  const hiddenFaculties = faculties.slice(MAX_FACULTY_TAGS);
                  return (
                    <tr key={listing.id}>
                      <td>
                        <span className="cell-with-thumb">
                          <span className="thumb" style={cover ? { backgroundImage: `url('${cover.url}')` } : undefined} aria-hidden="true" />
                          <span><strong>{listing.title}</strong><small>{listingTypeLabel(listing.listing_type, listing.listing_type_custom)} · {listing.neighborhood}</small></span>
                        </span>
                      </td>
                      <td>
                        {listing.landlords
                          ? (canSeeLandlords ? <Link href={`/landlords/${listing.landlords.id}`} className="text-link">{listing.landlords.full_name}</Link> : listing.landlords.full_name)
                          : <span className="pill pill-danger">Sans client</span>}
                      </td>
                      <td>
                        {houseLeases.length === 0 ? <span className="muted">—</span> : houseLeases.map((lease) => (
                          <span key={lease.id} className="lease-line">
                            {lease.status === "active" ? <strong>{lease.student_name}</strong> : <span>{lease.student_name}</span>}
                            <span className="cell-line contract-cell">
                              <Link href={`/student-contracts/${lease.id}`} className="text-link mono">{lease.reference}</Link>
                              {lease.document_url
                                ? <a href={lease.document_url} target="_blank" rel="noreferrer" className="doc-link" title="Ouvrir le contrat signé" aria-label={`Ouvrir le fichier du contrat ${lease.reference}`}><FileText size={14} aria-hidden="true" /></a>
                                : <small className="muted" title="Aucun fichier joint">{CONTRACT_STATUS[lease.status as keyof typeof CONTRACT_STATUS]?.label ?? lease.status}</small>}
                            </span>
                          </span>
                        ))}
                      </td>
                      <td>
                        <span className="tag-list">
                          {faculties.slice(0, MAX_FACULTY_TAGS).map((faculty) => <span key={faculty.id} className="tag">{faculty.name}</span>)}
                          {hiddenFaculties.length > 0 && (
                            <span className="tag tag-more" title={hiddenFaculties.map((faculty) => faculty.name).join(", ")}>+{hiddenFaculties.length}</span>
                          )}
                        </span>
                      </td>
                      <td className="nowrap">
                        <strong>{listing.price_tnd} TND</strong>
                        {listing.base_price_tnd !== undefined && listing.base_price_tnd !== listing.price_tnd && <small>Saisi : {listing.base_price_tnd} TND</small>}
                        <small>{listing.available_places} place{listing.available_places > 1 ? "s" : ""} dispo.</small>
                      </td>
                      <td>
                        <span className="status-stack">
                          <Link href={`/properties/${listing.id}/verification`} className={`pill pill-${LISTING_VERIFICATION[verification]?.tone ?? "warning"}`} title="Ouvrir la vérification">{LISTING_VERIFICATION[verification]?.label ?? verification}</Link>
                          <span className={`pill pill-${status.tone}`}>{listing.status === "published" ? "Publiée" : status.label}</span>
                        </span>
                      </td>
                      <td className="table-actions">
                        <RowMenu
                          items={[
                            { href: `/properties/${listing.id}/fiche`, label: "Voir la fiche", icon: <Eye size={15} aria-hidden="true" /> },
                            { href: `/properties/${listing.id}/verification`, label: "Vérification & publication", icon: <ShieldCheck size={15} aria-hidden="true" /> },
                            ...(canManage ? [{ href: `/properties/${listing.id}`, label: "Modifier la maison", icon: <PenLine size={15} aria-hidden="true" /> }] : []),
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
