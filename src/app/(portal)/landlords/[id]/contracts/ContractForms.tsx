"use client";

import { type ReactNode, useState } from "react";
import type { ActionState } from "@/lib/forms";
import { ActionDialog } from "@/components/admin/ActionDialog";
import { Field, useValues } from "@/components/admin/FormKit";
import { CONTRACT_STATUS, CONTRACT_STATUS_VALUES, LANDLORD_MODES, type LandlordMode } from "@/lib/landlord-shared";
import { markedUpPrice, clientNetPrice } from "@/lib/catalog-shared";
import { createLeaseContractAction } from "../../records-actions";
import { Select } from "@/components/admin/Select";

function StatusSelect({ value }: { value: string }) {
  return (
    <Select id="status" name="status" defaultValue={value}>
      {CONTRACT_STATUS_VALUES.filter((status) => status !== "ended" && status !== "cancelled").map((status) => (
        <option key={status} value={status}>{CONTRACT_STATUS[status].label}</option>
      ))}
    </Select>
  );
}

// client / mode are set when the form lists the houses of every client (page « Contrats étudiants »).
export type LeaseHouse = { id: string; title: string; price_tnd: number; base_price_tnd?: number; client?: string; mode?: LandlordMode };

// Rent entered (owner's share, the house's entered price by default) → rent paid by the student, computed live.
function RentFields({ initial, markupPct, clientPct, error }: { initial: string; markupPct: number; clientPct: number; error?: string }) {
  const [owner, setOwner] = useState(initial);
  const valid = /^\d+$/.test(owner) && Number(owner) > 0;
  return (
    <>
      <Field label="Loyer saisi / mois (TND) *" name="owner_rent_tnd" error={error} hint="Part du propriétaire.">
        <input id="owner_rent_tnd" name="owner_rent_tnd" type="number" min={1} step={1} value={owner} onChange={(event) => setOwner(event.target.value)} required />
      </Field>
      <div className="form-field computed-price">
        <label htmlFor="student_rent">Loyer étudiant (+ {markupPct} %)</label>
        <output id="student_rent" htmlFor="owner_rent_tnd" aria-live="polite">{valid ? `${markedUpPrice(Number(owner), markupPct)} TND` : "—"}</output>
      </div>
      <div className="form-field computed-price">
        <label htmlFor="client_net">Net client (− {clientPct} %)</label>
        <output id="client_net" htmlFor="owner_rent_tnd" aria-live="polite">{valid ? `${clientNetPrice(Number(owner), clientPct)} TND` : "—"}</output>
      </div>
    </>
  );
}
export type LeaseCase = { id: string; reference: string; student_name: string; listing_id: string | null; status: string };

// New lease with a student. Linking a rental case fills in the student and the house.
// Without landlordId (page « Contrats étudiants »), the client is the owner of the chosen house.
type LeaseProps = { landlordId?: string; mode?: LandlordMode; houses: LeaseHouse[]; cases: LeaseCase[]; today: string; markupPct: number; clientPct: number; returnTo?: string };

// Popup (page « Contrats étudiants »).
export function NewLeaseDialog({ label, buttonClass = "button-dark", ...props }: LeaseProps & { label: ReactNode; buttonClass?: string }) {
  return (
    <ActionDialog label={label} buttonClass={buttonClass} title="Nouveau contrat étudiant" description="Bail entre un étudiant et le client propriétaire de la maison"
      action={createLeaseContractAction} submitLabel="Créer le contrat" submitDisabled={props.houses.length === 0} wide>
      {(state) => <LeaseFields {...props} state={state} compact />}
    </ActionDialog>
  );
}

function LeaseFields({ landlordId, mode, houses, cases, today, markupPct, clientPct, returnTo, state, compact = false }: LeaseProps & { state: ActionState; compact?: boolean }) {
  const errors = state?.fieldErrors ?? {};
  const v = useValues(state);
  const [listingId, setListingId] = useState(v.text("listing_id", houses[0]?.id ?? ""));
  const [caseId, setCaseId] = useState(v.text("rental_case_id"));
  const linked = cases.find((item) => item.id === caseId);
  const house = houses.find((item) => item.id === (linked?.listing_id ?? listingId));
  const info = LANDLORD_MODES[mode ?? house?.mode ?? "delegated"];

  return (
    <>
      {landlordId && <input type="hidden" name="landlord_id" value={landlordId} />}
      {returnTo && <input type="hidden" name="return_to" value={returnTo} />}
      <p className="field-hint lease-intro">
        {!landlordId && house?.client && <>Client : <b>{house.client}</b> · {info.label}. </>}
        {info.signer}. {info.rentFlow}
      </p>
      {houses.length === 0 ? <p className="notice notice-info">{landlordId ? "Associe d’abord une maison à ce client." : "Aucune maison n’est associée à un client."}</p> : (
        <>
          <div className="form-grid">
            <Field label="Dossier de location (optionnel)" name="rental_case_id" error={errors.rental_case_id} hint="Lie le bail au compte de l’étudiant : le client « responsable » voit alors toutes ses coordonnées.">
              <Select id="rental_case_id" name="rental_case_id" value={caseId} onChange={(event) => setCaseId(event.target.value)} searchable searchPlaceholder="Rechercher : référence, étudiant">
                <option value="">Aucun : saisie manuelle</option>
                {cases.map((item) => <option key={item.id} value={item.id}>{item.reference} · {item.student_name}</option>)}
              </Select>
            </Field>
            <Field label="Maison *" name="listing_id" error={errors.listing_id}
              hint={linked?.listing_id ? `Reprise automatiquement du dossier ${linked.reference}. Choisis « Aucun » pour changer de maison.` : undefined}>
              <Select id="listing_id" name="listing_id" value={linked?.listing_id ?? listingId} disabled={Boolean(linked?.listing_id)} onChange={(event) => setListingId(event.target.value)} searchable searchPlaceholder="Rechercher une maison ou un client">
                {houses.map((item) => <option key={item.id} value={item.id}>{item.client ? `${item.title} · ${item.client}` : item.title}</option>)}
              </Select>
              {linked?.listing_id && <input type="hidden" name="listing_id" value={linked.listing_id} />}
            </Field>
            <Field label={linked ? "Nom de l’étudiant (repris du dossier si vide)" : "Nom de l’étudiant *"} name="student_name" error={errors.student_name}>
              <input id="student_name" name="student_name" defaultValue={v.text("student_name")} placeholder={linked?.student_name ?? "Prénom Nom"} />
            </Field>
            <Field label={linked ? "Téléphone (repris du profil si vide)" : "Téléphone *"} name="student_phone" error={errors.student_phone}>
              <input id="student_phone" name="student_phone" type="tel" defaultValue={v.text("student_phone")} placeholder="+216 22 111 222" />
            </Field>
          </div>
          <div className={compact ? "form-grid three" : "form-grid four"}>
            <RentFields key={house?.id} initial={v.text("owner_rent_tnd", house?.base_price_tnd ?? house?.price_tnd)} markupPct={markupPct} clientPct={clientPct} error={errors.owner_rent_tnd} />
            <Field label="Caution (TND)" name="deposit_tnd" error={errors.deposit_tnd}>
              <input id="deposit_tnd" name="deposit_tnd" type="number" min={0} step={1} defaultValue={v.text("deposit_tnd", 0)} />
            </Field>
            <Field label="Entrée *" name="start_date" error={errors.start_date}>
              <input id="start_date" name="start_date" type="date" defaultValue={v.text("start_date", today)} required />
            </Field>
            <Field label="Fin *" name="end_date" error={errors.end_date}>
              <input id="end_date" name="end_date" type="date" defaultValue={v.text("end_date")} required />
            </Field>
            <Field label="Statut" name="status">
              <StatusSelect value={v.text("status", "active")} />
            </Field>
            <Field label="Signé le" name="signed_on" error={errors.signed_on}>
              <input id="signed_on" name="signed_on" type="date" defaultValue={v.text("signed_on")} />
            </Field>
            {!compact && (
              <Field label="Contrat signé (PDF ou photo)" name="document" error={errors.document} hint="Obligatoire pour « En vigueur ». 10 Mo max.">
                <input id="document" name="document" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" />
              </Field>
            )}
          </div>
          {compact && (
            <div className="form-grid">
              <Field label="Contrat signé (PDF ou photo)" name="document" error={errors.document} hint="Obligatoire pour « En vigueur ». PDF, JPG ou PNG · 10 Mo max." wide>
                <input id="document" name="document" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" />
              </Field>
            </div>
          )}
          <div className="form-grid">
            <Field label="Notes (facultatives)" name="notes" wide={compact}>
              {compact
                ? <textarea id="notes" name="notes" rows={2} defaultValue={v.text("notes")} placeholder="Conditions particulières…" />
                : <input id="notes" name="notes" defaultValue={v.text("notes")} />}
            </Field>
          </div>
        </>
      )}
    </>
  );
}
