"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { FEATURE_KINDS, LISTING_GENDERS, LISTING_STATUSES, LISTING_TYPES, markedUpPrice, clientNetPrice, type Faculty, type Feature, type Landlord, type ListingDetail } from "@/lib/catalog-shared";
import { Field, FormError, SubmitButton, useValues } from "@/components/admin/FormKit";
import { saveListingAction } from "./actions";
import { FeatureSection } from "./FeatureSection";
import { QuickLandlordDialog } from "./QuickDialogs";
import { PhotoPicker } from "./PhotoPicker";
import { VideoPicker } from "./VideoPicker";
import { Select } from "@/components/admin/Select";

type Props = {
  listing?: ListingDetail;
  landlords: Pick<Landlord, "id" | "full_name" | "reference" | "phone" | "is_active">[];
  faculties: Pick<Faculty, "id" | "name" | "short_name" | "is_active">[];
  features: Feature[];
  markupPct: number;
  clientPct: number;
};

export function ListingForm({ listing, landlords, faculties, features, markupPct, clientPct }: Props) {
  const [state, action] = useActionState(saveListingAction, undefined);
  const errors = state?.fieldErrors ?? {};
  const v = useValues(state);
  const [facultyQuery, setFacultyQuery] = useState("");
  // Entered price → price shown to students (entered price + AlmaDwell percentage), updated while typing.
  const [basePrice, setBasePrice] = useState(() => v.text("price_tnd", listing?.base_price_tnd ?? listing?.price_tnd));
  const [baseSale, setBaseSale] = useState(() => v.text("sale_price_tnd", listing ? listing.base_sale_price_tnd ?? (listing.base_price_tnd === undefined ? listing.sale_price_tnd : null) : null));
  const shown = (value: string) => (/^\d+$/.test(value) && Number(value) > 0 ? `${markedUpPrice(Number(value), markupPct)} TND` : "—");
  const savedPhotos = [...(listing?.listing_photos ?? [])].sort((a, b) => a.sort_order - b.sort_order).map((photo) => photo.url);
  // "Autre": the exact type is typed in a text field.
  const [listingType, setListingType] = useState(() => v.text("listing_type", listing?.listing_type ?? "s0"));

  const selectedFaculties = v.list("faculties", listing?.listing_universities.map((link) => link.university_id) ?? []);
  const savedFeatures = new Map((listing?.listing_feature_values ?? []).map((item) => [item.feature_id, item.value]));
  const selectedFeatures = v.list("features", [...savedFeatures.keys()]);
  const featureValue = (id: string) => v.text(`feature_value_${id}`, savedFeatures.get(id));
  const featureSection = (kind: (typeof FEATURE_KINDS)[number]) => (
    <FeatureSection key={kind.value} kind={kind} features={features.filter((feature) => feature.kind === kind.value)}
      selected={selectedFeatures} valueFor={featureValue} errors={errors} />
  );
  // Publishing needs an approved verification (enforced by the database, migration 202612120004).
  const approved = listing?.verification_status === "approved";
  const kindOf =(value: (typeof FEATURE_KINDS)[number]["value"]) => FEATURE_KINDS.find((kind) => kind.value === value)!;
  const visibleFaculties = useMemo(() => {
    const term = facultyQuery.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
    return faculties.filter((faculty) => !term || `${faculty.short_name ?? ""} ${faculty.name}`.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().includes(term));
  }, [faculties, facultyQuery]);
  // Clients created from the popup are added to the list and selected right away (no reload).
  const [extraLandlords, setExtraLandlords] = useState<Props["landlords"]>([]);
  const [landlordId, setLandlordId] = useState(() => v.text("landlord_id", listing?.landlord_id));
  const [landlordDialog, setLandlordDialog] = useState(false);
  // Deduped: the quick-create action revalidates the page, so a new client can also come back in `landlords`.
  const activeLandlords = [...new Map([...landlords, ...extraLandlords].map((landlord) => [landlord.id, landlord])).values()].filter((landlord) => landlord.is_active || landlord.id === listing?.landlord_id);

  return (
    <form action={action} className="panel form-panel" noValidate>
      {listing && <input type="hidden" name="id" value={listing.id} />}
      <FormError state={state} />

      <h3 className="form-section-title">Client et facultés</h3>
      <div className="form-grid">
        <Field label="Client propriétaire *" name="landlord_id" error={errors.landlord_id} wide>
          <span className="select-with-action">
            <Select id="landlord_id" name="landlord_id" value={landlordId} onChange={(event) => setLandlordId(event.target.value)} required
              searchable searchPlaceholder="Rechercher un client : nom, téléphone, référence">
              <option value="">Choisir un client…</option>
              {activeLandlords.map((landlord) => (
                <option key={landlord.id} value={landlord.id}>{landlord.full_name} · {landlord.phone} ({landlord.reference})</option>
              ))}
            </Select>
            <button type="button" className="button-outline" onClick={() => setLandlordDialog(true)}><Plus size={15} aria-hidden="true" />Nouveau client</button>
          </span>
        </Field>
        {landlordDialog && (
          <QuickLandlordDialog onClose={() => setLandlordDialog(false)}
            onCreated={(landlord) => { setExtraLandlords((list) => [...list, landlord]); setLandlordId(landlord.id); setLandlordDialog(false); }} />
        )}

        <fieldset className={`form-field wide faculty-picker ${errors.faculties ? "has-error" : ""}`}>
          <legend>Facultés liées * <small>(au moins une)</small></legend>
          <label className="filter-search small">
            <Search size={14} aria-hidden="true" />
            <span className="sr-only">Filtrer les facultés</span>
            <input value={facultyQuery} onChange={(event) => setFacultyQuery(event.target.value)} placeholder="Filtrer les facultés" />
          </label>
          <div className="check-grid">
            {faculties.map((faculty) => (
              <label key={faculty.id} className="check-chip" hidden={!visibleFaculties.includes(faculty)}>
                <input type="checkbox" name="faculties" value={faculty.id} defaultChecked={selectedFaculties.includes(faculty.id)} />
                <span><strong>{faculty.short_name ?? faculty.name}</strong>{!faculty.is_active && " (masquée)"}</span>
              </label>
            ))}
          </div>
          {faculties.length === 0 && <p className="field-hint">Aucune faculté : <Link href="/universities/new" className="table-link">ajoute-en une</Link>.</p>}
          {errors.faculties && <p className="field-error" role="alert">{errors.faculties}</p>}
        </fieldset>
      </div>

      <h3 className="form-section-title">Description</h3>
      <div className="form-grid">
        <Field label="Titre *" name="title" error={errors.title} wide>
          <input id="title" name="title" defaultValue={v.text("title", listing?.title)} placeholder="Studio lumineux à El Manar 2" required />
        </Field>
        <Field label="Type *" name="listing_type" error={errors.listing_type}>
          <Select id="listing_type" name="listing_type" value={listingType} onChange={(event) => setListingType(event.target.value)}>
            {LISTING_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
          </Select>
        </Field>
        {listingType === "other" && (
          <Field label="Précise le type *" name="listing_type_custom" error={errors.listing_type_custom} hint="Affiché aux étudiants à la place du type.">
            <input id="listing_type_custom" name="listing_type_custom" maxLength={60} defaultValue={v.text("listing_type_custom", listing?.listing_type_custom)} placeholder="Duplex, villa, chambre chez l’habitant…" autoFocus />
          </Field>
        )}
        <Field label="Statut" name="status" error={errors.status}
          hint={approved ? "Seules les maisons publiées sont visibles par les étudiants" : "« Publiée » s’active une fois la vérification approuvée (tableau Maisons)."}>
          <Select id="status" name="status" defaultValue={v.text("status", listing?.status ?? "draft")}>
            {LISTING_STATUSES.map((status) => (
              <option key={status.value} value={status.value} disabled={status.value === "published" && !approved && listing?.status !== "published"}>{status.label}</option>
            ))}
          </Select>
        </Field>
        <fieldset className={`form-field wide ${errors.gender ? "has-error" : ""}`}>
          <legend>Pour qui ? *</legend>
          <div className="check-grid">
            {LISTING_GENDERS.map((gender) => (
              <label key={gender.value} className="check-chip">
                <input type="radio" name="gender" value={gender.value} defaultChecked={v.text("gender", listing?.gender) === gender.value} required />
                <span>{gender.label}</span>
              </label>
            ))}
          </div>
          {errors.gender && <p className="field-error" role="alert">{errors.gender}</p>}
        </fieldset>
        <Field label="Titre court (cartes)" name="short_title">
          <input id="short_title" name="short_title" defaultValue={v.text("short_title", listing?.short_title)} placeholder="Studio lumineux · El Manar 2" />
        </Field>
        <Field label="Accroche (page détail)" name="headline">
          <input id="headline" name="headline" defaultValue={v.text("headline", listing?.headline)} placeholder="Studio lumineux à deux pas du campus." />
        </Field>
        <Field label="Phrase courte" name="tagline" wide>
          <input id="tagline" name="tagline" defaultValue={v.text("tagline", listing?.tagline)} placeholder="Un coin calme et lumineux pour étudier après les cours." />
        </Field>
        <Field label="Description" name="description" wide>
          <textarea id="description" name="description" rows={3} defaultValue={v.text("description", listing?.description)} />
        </Field>
      </div>

      <h3 className="form-section-title">Adresse</h3>
      <div className="form-grid">
        <Field label="Quartier *" name="neighborhood" error={errors.neighborhood}>
          <input id="neighborhood" name="neighborhood" defaultValue={v.text("neighborhood", listing?.neighborhood)} placeholder="El Manar 2" required />
        </Field>
        <Field label="Ville" name="city">
          <input id="city" name="city" defaultValue={v.text("city", listing?.city ?? "Tunis")} />
        </Field>
        <Field label="Lien Google Maps privé (adresse exacte)" name="private_maps_url" error={errors.private_maps_url} hint="Réservé à l’équipe : jamais affiché aux étudiants.">
          <input id="private_maps_url" name="private_maps_url" type="url" defaultValue={v.text("private_maps_url", listing?.private_maps_url)} placeholder="https://maps.google.com/…" />
        </Field>
        <Field label="Lien affiché aux étudiants" name="maps_url" error={errors.maps_url} hint="Ex. le quartier ou un point proche. Vide = recherche du quartier et de la ville.">
          <input id="maps_url" name="maps_url" type="url" defaultValue={v.text("maps_url", listing?.maps_url)} placeholder="https://maps.google.com/…" />
        </Field>
      </div>

      <h3 className="form-section-title">Prix, capacité et disponibilité</h3>
      <div className="form-grid four">
        <Field label="Prix saisi / mois (TND) *" name="price_tnd" error={errors.price_tnd} hint="Prix du propriétaire.">
          <input id="price_tnd" name="price_tnd" type="number" min={1} value={basePrice} onChange={(event) => setBasePrice(event.target.value)} required />
        </Field>
        <div className="form-field computed-price">
          <label htmlFor="price_shown">Prix affiché (+ {markupPct} %)</label>
          <output id="price_shown" htmlFor="price_tnd" aria-live="polite">{shown(basePrice)}</output>
          <p className="field-hint">Calculé automatiquement. C’est le prix utilisé partout sur le site.{/^\d+$/.test(basePrice) && Number(basePrice) > 0 ? ` Net client (− ${clientPct} %) : ${clientNetPrice(Number(basePrice), clientPct)} TND.` : ""}</p>
        </div>
        <Field label="Prix soldé saisi (TND)" name="sale_price_tnd" error={errors.sale_price_tnd} hint="Vide = pas de promotion">
          <input id="sale_price_tnd" name="sale_price_tnd" type="number" min={1} value={baseSale} onChange={(event) => setBaseSale(event.target.value)} />
        </Field>
        <div className="form-field computed-price">
          <label htmlFor="sale_shown">Prix soldé affiché (+ {markupPct} %)</label>
          <output id="sale_shown" htmlFor="sale_price_tnd" aria-live="polite">{shown(baseSale)}</output>
        </div>
        <Field label="Disponible dès *" name="available_from" error={errors.available_from}>
          <input id="available_from" name="available_from" type="date" defaultValue={v.text("available_from", listing?.available_from)} required />
        </Field>
        <Field label="Capacité (étudiants)" name="capacity" error={errors.capacity}>
          <input id="capacity" name="capacity" type="number" min={1} defaultValue={v.text("capacity", listing?.capacity ?? 1)} />
        </Field>
        <Field label="Places disponibles" name="available_places" error={errors.available_places}>
          <input id="available_places" name="available_places" type="number" min={0} defaultValue={v.text("available_places", listing?.available_places ?? 1)} />
        </Field>
        <Field label="Minutes à pied du campus" name="walk_minutes" error={errors.walk_minutes}>
          <input id="walk_minutes" name="walk_minutes" type="number" min={0} defaultValue={v.text("walk_minutes", listing?.walk_minutes ?? 10)} />
        </Field>
        <Field label="Options 24 h (total)" name="hold_slots_total">
          <input id="hold_slots_total" name="hold_slots_total" type="number" min={0} max={3} defaultValue={v.text("hold_slots_total", listing?.hold_slots_total ?? 3)} />
        </Field>
        <Field label="Options 24 h libres" name="hold_slots_available">
          <input id="hold_slots_available" name="hold_slots_available" type="number" min={0} max={3} defaultValue={v.text("hold_slots_available", listing?.hold_slots_available ?? 3)} />
        </Field>
      </div>

      {featureSection(kindOf("equipment"))}

      {featureSection(kindOf("trust"))}
      <div className="form-grid four">
        <Field label="Housing Confidence (0-100)" name="confidence_score" error={errors.confidence_score}>
          <input id="confidence_score" name="confidence_score" type="number" min={0} max={100} defaultValue={v.text("confidence_score", listing?.confidence_score)} />
        </Field>
      </div>

      {featureSection(kindOf("nearby"))}
      {featureSection(kindOf("condition"))}
      {featureSection(kindOf("highlight"))}

      <h3 className="form-section-title">Photos</h3>
      <PhotoPicker saved={savedPhotos} error={errors.photos} />

      <h3 className="form-section-title">Vidéo</h3>
      <VideoPicker saved={v.text("video_url", listing?.video_url) || null} error={errors.video_url} />

      <div className="form-footer">
        <span />
        <div className="form-actions">
          <Link href="/properties" className="button-outline">Annuler</Link>
          <SubmitButton>{listing ? "Enregistrer la maison" : "Créer la maison"}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
