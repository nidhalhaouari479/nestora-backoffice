import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, Check, Info, PenLine, ShieldCheck } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { LISTING_VERIFICATION, listingTypeLabel } from "@/lib/catalog-shared";
import { eventStamp } from "@/lib/contract-events";
import { eligibility, getListingReview } from "@/lib/listing-review";
import { REVIEW_CHECKS } from "@/lib/listing-review-shared";
import { DecisionButtons, ExtraInfoDialog, PublishControls, ReviewChecklist } from "./ReviewControls";

export const metadata: Metadata = { title: "Vérification d’une maison" };

const TONE = { ok: "success", wait: "warning", bad: "danger" } as const;

// Maquette « Feature 02 »: 5 checks → approval → publication (3 conditions), every decision kept in the history.
export default async function ListingVerificationPage({ params }: PageProps<"/properties/[id]/verification">) {
  const staff = await requireStaff("properties");
  const { id } = await params;
  const review = await getListingReview(id);
  if (!review) notFound();
  const { listing, events, reviewer } = review;

  const canManage = staff.permissions.includes("properties.manage");
  const reviewing = listing.verification_status === "pending";
  const published = listing.status === "published";
  const verification = LISTING_VERIFICATION[listing.verification_status] ?? LISTING_VERIFICATION.pending;
  const done = REVIEW_CHECKS.filter((check) => listing.review_checks[check.key]).length;
  const progress = Math.round((done / REVIEW_CHECKS.length) * 100);
  const conditions = eligibility(listing, reviewer);
  const ready = conditions.every((condition) => condition.ok);
  const cover = listing.photos[0];
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis" }).format(new Date());
  const lastDecision = events.find((event) => event.title === "Vérification approuvée" || event.title === "Vérification rejetée");
  const priceNote = listing.base_price_tnd !== undefined && listing.base_price_tnd !== listing.price_tnd ? ` · ${listing.base_price_tnd} TND saisi` : "";
  const banner = published
    ? { tone: "success", icon: Check, title: "Visible et réservable selon disponibilité", text: "Le logement satisfait actuellement les conditions de publication." }
    : ready
      ? { tone: "info", icon: Info, title: "Prête à publier", text: "Les trois conditions de publication sont réunies." }
      : { tone: listing.verification_status === "rejected" ? "danger" : "warning", icon: AlertTriangle, title: "Publication bloquée", text: "Compléter les conditions non validées ci-dessus avant de publier." };
  const BannerIcon = banner.icon;

  const facts: [string, React.ReactNode][] = [
    ["Adresse / localisation", <>{listing.neighborhood}, {listing.city}{listing.maps_url && <> · <a href={listing.maps_url} target="_blank" rel="noreferrer" className="text-link">Voir sur la carte</a></>}</>],
    ["Type de logement", listingTypeLabel(listing.listing_type, listing.listing_type_custom)],
    ["Places", `${listing.available_places} disponible(s) sur ${listing.capacity}`],
    ["Loyer affiché", `${listing.price_tnd} TND${priceNote}`],
    ["Client lié", listing.landlord
      ? <Link href={`/landlords/${listing.landlord.id}`} className="text-link">{listing.landlord.full_name}</Link>
      : <span className="pill pill-danger">Sans client</span>],
    ["Facultés", listing.faculties.length ? listing.faculties.join(", ") : "Aucune"],
    ["Photos", `${listing.photos.length} photo${listing.photos.length > 1 ? "s" : ""}`],
  ];

  return (
    <div className="page">
      <Link href="/properties" className="page-back"><ArrowLeft size={15} aria-hidden="true" />Retour aux maisons</Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Offre · Maisons</p>
          <h2>Vérification d’une maison</h2>
          <p>Contrôler les informations du logement et autoriser sa publication dans l’application étudiante.</p>
        </div>
        {canManage && (
          <div className="page-actions">
            <Link href={`/properties/${listing.id}`} className="button-outline"><PenLine size={16} aria-hidden="true" />Modifier la maison</Link>
            <PublishControls id={listing.id} published={published} eligible={ready} buttonClass={published ? "button-outline button-danger-text" : "button-dark"} />
          </div>
        )}
      </div>

      <section className="panel review-summary">
        <span className="review-cover" style={cover ? { backgroundImage: `url('${cover.url}')` } : undefined} aria-hidden="true" />
        <div className="review-summary-main">
          <h3>{listing.title}</h3>
          <p>{listingTypeLabel(listing.listing_type, listing.listing_type_custom)} · {listing.neighborhood}, {listing.city} · Réf. <span className="mono">{listing.id.slice(0, 8).toUpperCase()}</span></p>
          <div className="tag-list">
            <span className={`pill pill-${verification.tone}`}>{verification.label}</span>
            <span className={`pill ${published ? "pill-success" : "pill-neutral"}`}>{published ? "Publiée" : "Non publiée"}</span>
            <span className={`pill ${listing.available_places > 0 ? "pill-info" : "pill-neutral"}`}>{listing.available_places} place{listing.available_places > 1 ? "s" : ""} disponible{listing.available_places > 1 ? "s" : ""}</span>
          </div>
        </div>
        <div className="review-price">
          <strong>{listing.price_tnd} TND</strong>
          <small>Loyer affiché{priceNote}</small>
        </div>
      </section>

      <div className="panel-grid">
        <div className="panel-stack">
          <section className="panel">
            <header className="panel-header">
              <div><h3>Contrôles avant publication</h3><p>{done}/{REVIEW_CHECKS.length} validés · cochez chaque point après l’avoir vérifié.</p></div>
              <strong className="review-percent">{progress} %</strong>
            </header>
            <div className="panel-pad">
              <span className="progress" aria-hidden="true"><i className={done === REVIEW_CHECKS.length ? "progress-teal" : "progress-amber"} style={{ width: `${progress}%` }} /></span>
              <ReviewChecklist id={listing.id} checks={listing.review_checks} editable={canManage && reviewing} today={today}
                inspection={{ by: listing.inspection_by, date: listing.inspection_date, notes: listing.inspection_notes }} />
              {listing.inspection_notes && <p className="detail-note"><span>Compte rendu du contrôle terrain</span>{listing.inspection_notes}</p>}
              {!reviewing && canManage && (
                <p className="notice notice-info"><Info size={16} aria-hidden="true" /><span>Pour modifier ces contrôles, utilisez « Réexaminer la maison ». Une nouvelle revue rendra la maison non publiée.</span></p>
              )}
            </div>
          </section>

          <section id="fiche" className="panel table-panel anchor-target">
            <header className="panel-header table-panel-header">
              <div><h3>Informations existantes de la maison</h3><p>Résumé de la fiche « Maisons ». La validation doit correspondre aux valeurs réellement enregistrées.</p></div>
              {canManage && <Link href={`/properties/${listing.id}`}>Modifier</Link>}
            </header>
            <dl className="info-list">
              {facts.map(([label, content]) => <div key={label}><dt>{label}</dt><dd>{content}</dd></div>)}
            </dl>
          </section>

          <section className="panel table-panel">
            <header className="panel-header table-panel-header">
              <div><h3>Informations complémentaires</h3><p>Lignes clé / valeur libres ajoutées par l’équipe (étage, internet, charges…).</p></div>
              {canManage && <ExtraInfoDialog id={listing.id} items={listing.extra_info} />}
            </header>
            {listing.extra_info.length === 0 ? <p className="panel-empty">Aucune information complémentaire.</p> : (
              <dl className="info-list">
                {listing.extra_info.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
              </dl>
            )}
          </section>
        </div>

        <div className="panel-stack">
          <section className="panel">
            <header className="panel-header"><div><h3>Publication &amp; éligibilité</h3><p>Une maison n’est visible que si les trois conditions sont réunies.</p></div><ShieldCheck size={18} aria-hidden="true" /></header>
            <div className="panel-pad">
              <ul className="eligibility">
                {conditions.map((condition) => (
                  <li key={condition.title} className={condition.ok ? "ok" : "ko"}>
                    {condition.ok ? <Check size={15} aria-hidden="true" /> : <AlertTriangle size={15} aria-hidden="true" />}
                    <span>
                      <strong>{condition.title}</strong><small>{condition.detail}</small>
                      {condition.href &&<Link href={condition.href} className="text-link">Approuver le client dans la liste Clients →</Link>}
                    </span>
                  </li>
                ))}
              </ul>
              <p className={`eligibility-banner tone-${banner.tone}`}><BannerIcon size={16} aria-hidden="true" /><span><strong>{banner.title}</strong>{banner.text}</span></p>
              {canManage && (
                <>
                  <DecisionButtons id={listing.id} reviewing={reviewing} allChecked={done === REVIEW_CHECKS.length} published={published} />
                  <PublishControls id={listing.id} published={published} eligible={ready} />
                </>
              )}
              {listing.verification_status === "rejected" && listing.verification_note && (
                <p className="notice notice-error"><AlertTriangle size={16} aria-hidden="true" /><span><strong>Motif du rejet</strong><br />{listing.verification_note}</span></p>
              )}
              {listing.verification_status !== "pending" && lastDecision && (
                <p className="review-signature">
                  {listing.verification_status === "approved" ? "Approuvée" : "Rejetée"} par {lastDecision.actor_name ?? "l’administration"} · {eventStamp(lastDecision.created_at)}
                </p>
              )}
            </div>
          </section>

          <section className="panel">
            <header className="panel-header"><div><h3>Historique de vérification</h3><p>Chaque décision garde son auteur et sa date.</p></div></header>
            {events.length === 0 ? <p className="panel-empty">Aucune décision enregistrée.</p> : (
              <div className="panel-pad">
                <ol className="event-list review-events">
                  {events.map((event) => (
                    <li key={event.id} className={`tone-${TONE[event.tone] ?? "warning"}`}>
                      <strong>{event.title}</strong>
                      {event.detail && <p>{event.detail}</p>}
                      <small>{eventStamp(event.created_at)}{event.actor_name ? ` · ${event.actor_name}` : ""}</small>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
