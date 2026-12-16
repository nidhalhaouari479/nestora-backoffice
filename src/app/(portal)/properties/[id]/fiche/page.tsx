import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, PenLine, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { requireStaff } from "@/lib/auth/session";
import { getClientCommissionPct, getListing, listFeatures } from "@/lib/catalog";
import { FEATURE_KINDS, LISTING_GENDERS, LISTING_VERIFICATION, clientNetPrice, listingStatus, listingTypeLabel } from "@/lib/catalog-shared";
import { getListingReview } from "@/lib/listing-review";
import { formatDate } from "@/lib/students";

export const metadata: Metadata = { title: "Fiche maison" };

type Fact = [string, ReactNode];

function FactList({ facts }: { facts: Fact[] }) {
  return (
    <dl className="info-list">
      {facts.map(([label, content]) => <div key={label}><dt>{label}</dt><dd>{content === "" || content === null || content === undefined ? "—" : content}</dd></div>)}
    </dl>
  );
}

const yesNo = (value: boolean) => <span className={`pill ${value ? "pill-success" : "pill-neutral"}`}>{value ? "Oui" : "Non"}</span>;

// Read-only: every value stored for the house, without any control. Editing stays on /properties/[id].
export default async function ListingSheetPage({ params }: PageProps<"/properties/[id]/fiche">) {
  const staff = await requireStaff("properties");
  const { id } = await params;
  const [listing, review, features, clientPct] = await Promise.all([getListing(id), getListingReview(id), listFeatures(), getClientCommissionPct()]);
  if (!listing || !review) notFound();
  const { landlord, faculties, extra_info: extraInfo, verification_status: verificationStatus, verification_note: verificationNote } = review.listing;

  const canManage = staff.permissions.includes("properties.manage");
  const status = listingStatus(listing.status);
  const verification = LISTING_VERIFICATION[verificationStatus] ?? LISTING_VERIFICATION.pending;
  const photos = [...listing.listing_photos].sort((a, b) => a.sort_order - b.sort_order);
  const base = listing.base_price_tnd ?? listing.price_tnd;
  const baseSale = listing.base_sale_price_tnd ?? null;
  const gender = LISTING_GENDERS.find((item) => item.value === listing.gender)?.label ?? listing.gender;
  const featureById = new Map(features.map((feature) => [feature.id, feature]));
  const featureGroups = FEATURE_KINDS.map((kind) => ({
    kind,
    items: listing.listing_feature_values
      .map((row) => ({ feature: featureById.get(row.feature_id), value: row.value }))
      .filter((row): row is { feature: NonNullable<typeof row.feature>; value: string } => row.feature?.kind === kind.value)
      .sort((a, b) => a.feature.sort_order - b.feature.sort_order),
  })).filter((group) => group.items.length > 0);

  const general: Fact[] = [
    ["Titre", listing.title],
    ["Titre court", listing.short_title],
    ["Accroche", listing.headline],
    ["Slogan", listing.tagline],
    ["Type de logement", listingTypeLabel(listing.listing_type, listing.listing_type_custom)],
    ["Public", gender],
    ["Référence", <span key="ref" className="mono">{listing.id.slice(0, 8).toUpperCase()}</span>],
    ["Slug", <span key="slug" className="mono">{listing.slug}</span>],
  ];
  const location: Fact[] = [
    ["Quartier", listing.neighborhood],
    ["Ville", listing.city],
    ["Lien carte (étudiants)", listing.maps_url ? <a href={listing.maps_url} target="_blank" rel="noreferrer" className="text-link">Ouvrir la carte</a> : ""],
    ["Adresse exacte (équipe)", listing.private_maps_url ? <a href={listing.private_maps_url} target="_blank" rel="noreferrer" className="text-link">Ouvrir la carte</a> : ""],
    ["Distance à pied", listing.walk_minutes ? `${listing.walk_minutes} min` : ""],
    ["Facultés", faculties.length ? <span className="tag-list">{faculties.map((name) => <span key={name} className="pill pill-neutral">{name}</span>)}</span> : "Aucune"],
  ];
  const prices: Fact[] = [
    ["Prix saisi (client)", `${base} TND`],
    ["Loyer affiché aux étudiants", `${listing.price_tnd} TND`],
    ["Prix promo saisi", baseSale !== null ? `${baseSale} TND` : ""],
    ["Prix promo affiché", listing.sale_price_tnd !== null ? `${listing.sale_price_tnd} TND` : ""],
    [`Net client (−${clientPct} %)`, `${clientNetPrice(baseSale ?? base, clientPct)} TND`],
    ["Services inclus", yesNo(listing.service_included)],
  ];
  const capacity: Fact[] = [
    ["Capacité", `${listing.capacity} place${listing.capacity > 1 ? "s" : ""}`],
    ["Places disponibles", String(listing.available_places)],
    ["Réservations (holds)", `${listing.hold_slots_available} disponible(s) sur ${listing.hold_slots_total}`],
    ["Disponible à partir du", formatDate(listing.available_from)],
  ];
  const trust: Fact[] = [
    ["Statut", <span key="status" className={`pill pill-${status.tone}`}>{status.label}</span>],
    ["Vérification", <span key="verif" className={`pill pill-${verification.tone}`}>{verification.label}</span>],
    ...(verificationStatus === "rejected" && verificationNote ? [["Motif du rejet", verificationNote] as Fact] : []),
    ["Visitée sur place", yesNo(listing.verified_onsite)],
    ["Adresse vérifiée", yesNo(listing.address_verified)],
    ["Photos vérifiées", yesNo(listing.photos_verified)],
    ["Client vérifié", yesNo(listing.landlord_verified)],
    ["Score de confiance", listing.confidence_score !== null ? `${listing.confidence_score} %` : ""],
  ];

  return (
    <div className="page">
      <Link href="/properties" className="page-back"><ArrowLeft size={15} aria-hidden="true" />Retour aux maisons</Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Maisons · Fiche</p>
          <h2>{listing.title}</h2>
          <p>{listingTypeLabel(listing.listing_type, listing.listing_type_custom)} · {listing.neighborhood}, {listing.city}</p>
        </div>
        <div className="page-actions">
          <Link href={`/properties/${listing.id}/verification`} className="button-outline"><ShieldCheck size={16} aria-hidden="true" />Vérification &amp; publication</Link>
          {canManage && <Link href={`/properties/${listing.id}`} className="button-dark"><PenLine size={16} aria-hidden="true" />Modifier la maison</Link>}
        </div>
      </div>

      <section className="panel table-panel">
        <header className="panel-header table-panel-header"><div><h3>Photos</h3><p>{photos.length} photo{photos.length > 1 ? "s" : ""}, dans l’ordre d’affichage.</p></div></header>
        {photos.length === 0 ? <p className="panel-empty">Aucune photo.</p> : (
          <div className="sheet-photos">
            {photos.map((photo, index) => (
              <a key={photo.url} href={photo.url} target="_blank" rel="noreferrer" title={photo.alt || `Photo ${index + 1}`}>
                <span style={{ backgroundImage: `url('${photo.url}')`, backgroundPosition: photo.position || "center" }} aria-hidden="true" />
                {index === 0 && <small>Couverture</small>}
              </a>
            ))}
          </div>
        )}
      </section>

      <div className="panel-grid">
        <div className="panel-stack">
          <section className="panel table-panel">
            <header className="panel-header table-panel-header"><div><h3>Informations générales</h3></div></header>
            <FactList facts={general} />
            {listing.description && <p className="detail-note sheet-description"><span>Description</span>{listing.description}</p>}
          </section>
          <section className="panel table-panel">
            <header className="panel-header table-panel-header"><div><h3>Localisation</h3></div></header>
            <FactList facts={location} />
          </section>
          <section className="panel table-panel">
            <header className="panel-header table-panel-header"><div><h3>Prix</h3></div></header>
            <FactList facts={prices} />
          </section>
          <section className="panel table-panel">
            <header className="panel-header table-panel-header"><div><h3>Caractéristiques</h3></div></header>
            {featureGroups.length === 0 ? <p className="panel-empty">Aucune caractéristique.</p> : (
              <FactList facts={featureGroups.map(({ kind, items }) => [kind.label, (
                <span key={kind.value} className="tag-list">
                  {items.map(({ feature, value }) => (
                    <span key={feature.id} className="pill pill-neutral">{feature.name}{value ? ` · ${kind.input === "minutes" ? `${value} min` : value}` : ""}</span>
                  ))}
                </span>
              )])} />
            )}
          </section>
          <section className="panel table-panel">
            <header className="panel-header table-panel-header"><div><h3>Informations complémentaires</h3></div></header>
            {extraInfo.length === 0 ? <p className="panel-empty">Aucune information complémentaire.</p> : <FactList facts={extraInfo.map((row) => [row.label, row.value])} />}
          </section>
        </div>

        <div className="panel-stack">
          <section className="panel table-panel">
            <header className="panel-header table-panel-header"><div><h3>Client</h3></div></header>
            {landlord ? (
              <FactList facts={[
                ["Nom", <Link key="client" href={`/landlords/${landlord.id}`} className="text-link">{landlord.full_name}</Link>],
                ["Compte", yesNo(landlord.is_active)],
              ]} />
            ) : <p className="panel-empty">Aucun client lié.</p>}
          </section>
          <section className="panel table-panel">
            <header className="panel-header table-panel-header"><div><h3>Places &amp; disponibilité</h3></div></header>
            <FactList facts={capacity} />
          </section>
          <section className="panel table-panel">
            <header className="panel-header table-panel-header"><div><h3>Statut &amp; confiance</h3></div></header>
            <FactList facts={trust} />
          </section>
        </div>
      </div>
    </div>
  );
}
