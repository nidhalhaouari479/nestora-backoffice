import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, ExternalLink, MapPin } from "lucide-react";
import { requireLandlord } from "@/lib/auth/landlord";
import {
  CLIENT_HOUSE_STATES, LISTING_STATUS, PENDING_VISIT, TENANT_ACTIVE,
  getClientHouse, listClientHouseRequests, listClientTenants, listClientVisits,
} from "@/lib/client-portal";
import { requestStatus } from "@/lib/client-requests-shared";
import { FEATURE_KINDS, LISTING_GENDERS, listingTypeLabel } from "@/lib/catalog-shared";
import { todayInTunis } from "@/lib/calendar";
import { ChangeRequestButton, HouseStateControl } from "@/components/landlord/HouseControls";

export const metadata: Metadata = { title: "Ma maison" };

const money = new Intl.NumberFormat("fr-FR");
const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Tunis" });
const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });

function formatDate(value: string | null) {
  return value ? dateFormat.format(new Date(value.length === 10 ? `${value}T12:00:00` : value)) : "—";
}

function stateLabel(value: string | null) {
  return CLIENT_HOUSE_STATES.find((state) => state.value === value)?.label ?? LISTING_STATUS[value ?? ""]?.label ?? value ?? "—";
}

export default async function ClientHousePage({ params }: PageProps<"/client/maisons/[id]">) {
  const account = await requireLandlord();
  const { id } = await params;
  const house = await getClientHouse(account.id, id);
  if (!house) notFound();
  const [requests, visits, tenants] = await Promise.all([listClientHouseRequests(account.id, house.id), listClientVisits(account.id), listClientTenants(account.id)]);

  const today = todayInTunis();
  const houseVisits = visits.filter((visit) => visit.listing_id === house.id);
  const status = LISTING_STATUS[house.status] ?? { label: house.status, tone: "neutral" };
  const gender = LISTING_GENDERS.find((item) => item.value === house.gender)?.label ?? house.gender;
  // « Confiance » items ticked by the team (list managed in Caractéristiques).
  const checks = house.features.filter((feature) => feature.kind === "trust");

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <Link href="/client/maisons" className="back-to-list"><ArrowLeft size={14} aria-hidden="true" />Mes maisons</Link>
          <h2>{house.title}</h2>
          <p><MapPin size={13} aria-hidden="true" className="inline-icon" />{house.neighborhood}, {house.city} · {listingTypeLabel(house.listing_type, house.listing_type_custom)} · <span className={`pill pill-${status.tone}`}>{status.label}</span></p>
        </div>
        <div className="page-actions"><ChangeRequestButton id={house.id} title={house.title} /></div>
      </div>

      {house.photos.length > 0 && (
        <section className="house-gallery" aria-label="Photos">
          {house.photos.map((photo, index) => (
            <a key={photo.url} href={photo.url} target="_blank" rel="noreferrer" className={index === 0 ? "is-cover" : undefined}
              style={{ backgroundImage: `url('${photo.url}')` }} aria-label={`Photo ${index + 1} (ouvrir en grand)`} />
          ))}
        </section>
      )}

      <div className="house-detail-grid">
        <div className="house-detail-main">
          <section className="panel">
            <div className="panel-header"><div><h3>État de la maison</h3><p>Change-le dès que ta maison est louée ou ne peut plus être visitée.</p></div></div>
            <HouseStateControl id={house.id} status={house.status} />
          </section>

          <section className="panel table-panel">
            <h3 className="table-panel-header">Informations</h3>
            <dl className="info-list">
              <div><dt>Prix affiché aux étudiants</dt><dd>{money.format(house.price_tnd)} DT / mois{house.sale_price_tnd ? ` · soldé ${money.format(house.sale_price_tnd)} DT` : ""}</dd></div>
              <div><dt>Ton prix</dt><dd>{house.base_price_tnd !== null ? `${money.format(house.base_price_tnd)} DT / mois` : "—"}{house.base_sale_price_tnd ? ` · soldé ${money.format(house.base_sale_price_tnd)} DT` : ""}</dd></div>
              <div><dt>Type</dt><dd>{listingTypeLabel(house.listing_type, house.listing_type_custom)}</dd></div>
              <div><dt>Public accueilli</dt><dd>{gender}</dd></div>
              <div><dt>Capacité</dt><dd>{house.capacity} personne{house.capacity > 1 ? "s" : ""}</dd></div>
              <div><dt>Places libres</dt><dd>{house.available_places} / {house.capacity}</dd></div>
              <div><dt>Disponible à partir du</dt><dd>{formatDate(house.available_from)}</dd></div>
              <div><dt>À pied de la faculté</dt><dd>{house.walk_minutes} min</dd></div>
              <div><dt>Quartier</dt><dd>{house.neighborhood}, {house.city}</dd></div>
              <div><dt>Localisation</dt><dd>{house.maps_url ? <a href={house.maps_url} target="_blank" rel="noreferrer" className="text-link">Voir sur la carte <ExternalLink size={12} aria-hidden="true" /></a> : "—"}</dd></div>
              <div><dt>En ligne depuis</dt><dd>{formatDate(house.published_at)}</dd></div>
              <div><dt>Dernière mise à jour</dt><dd>{formatDate(house.updated_at)}</dd></div>
            </dl>
          </section>

          {(house.headline || house.tagline || house.description) && (
            <section className="panel">
              <div className="panel-header"><div><h3>Annonce</h3><p>Texte présenté aux étudiants.</p></div></div>
              {house.headline && house.headline !== house.title && <p className="house-headline">{house.headline}</p>}
              {house.tagline && <p className="detail-note"><span>Accroche</span>{house.tagline}</p>}
              {house.description && <p className="house-description">{house.description}</p>}
            </section>
          )}

          {FEATURE_KINDS.filter((kind) => kind.value !== "trust").map((kind) => {
            const items = house.features.filter((feature) => feature.kind === kind.value);
            if (items.length === 0) return null;
            return (
              <section key={kind.value} className="panel">
                <div className="panel-header"><div><h3>{kind.label}</h3></div></div>
                <ul className="house-features">
                  {items.map((feature) => (
                    <li key={feature.name}><Check size={14} aria-hidden="true" />{feature.name}{feature.value && <small>{kind.input === "minutes" ? `${feature.value} min` : feature.value}</small>}</li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        <aside className="house-detail-side">
          <section className="panel">
            <div className="panel-header"><div><h3>Activité</h3></div></div>
            <dl className="house-stats">
              <div><dt>Visites à traiter</dt><dd>{houseVisits.filter((visit) => PENDING_VISIT.includes(visit.status)).length}</dd></div>
              <div><dt>Visites à venir</dt><dd>{houseVisits.filter((visit) => visit.status === "confirmed" && (visit.confirmed_date ?? "") >= today).length}</dd></div>
              <div><dt>Locataires</dt><dd>{tenants.filter((tenant) => tenant.listing_id === house.id && TENANT_ACTIVE.includes(tenant.status)).length}</dd></div>
              <div><dt>Places libres</dt><dd>{house.available_places}/{house.capacity}</dd></div>
            </dl>
            <p className="house-side-links"><Link href="/client/visites">Demandes de visite</Link> · <Link href="/client/locataires">Mes locataires</Link></p>
          </section>

          <section className="panel">
            <div className="panel-header"><div><h3>Facultés proches</h3></div></div>
            {house.faculties.length ? <div className="tag-list">{house.faculties.map((name) => <span key={name} className="tag">{name}</span>)}</div> : <p className="field-hint">Aucune faculté liée.</p>}
          </section>

          <section className="panel">
            <div className="panel-header"><div><h3>Vérifications AlmaDwell</h3></div></div>
            {checks.length === 0 ? <p className="field-hint">Aucune vérification enregistrée pour le moment.</p> : (
              <ul className="house-checks">
                {checks.map((check) => (
                  <li key={check.name} className="is-ok"><Check size={14} aria-hidden="true" />{check.name}{check.value && <small>{check.value}</small>}</li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel">
            <div className="panel-header"><div><h3>Mes demandes</h3><p>Messages et changements d’état envoyés à l’équipe.</p></div><Link href="/client/demandes" className="text-link">Tout voir</Link></div>
            {requests.length === 0 ? <p className="field-hint">Aucune demande pour cette maison.</p> : (
              <ul className="house-requests">
                {requests.map((request) => (
                  <li key={request.id}>
                    <div className="house-request-head">
                      <small>{dateTimeFormat.format(new Date(request.created_at))}</small>
                      <span className={`pill pill-${requestStatus(request.status).tone}`}>{requestStatus(request.status).client}</span>
                    </div>
                    <p>{request.kind === "status" ? `État changé : ${stateLabel(request.from_status)} → ${stateLabel(request.to_status)}` : request.message}</p>
                    {request.reply && <p className={`request-reply${request.status === "rejected" ? " is-rejected" : ""}`}><span>{request.status === "rejected" ? "Motif du refus" : "Réponse d’AlmaDwell"}</span>{request.reply}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
