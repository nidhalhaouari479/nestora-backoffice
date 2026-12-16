"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";
import type { Landlord, LandlordMode } from "@/lib/catalog-shared";
import { LANDLORD_MODES } from "@/lib/landlord-shared";
import { Checkbox, Field, FormError, SubmitButton, useValues } from "@/components/admin/FormKit";
import { PasswordInput } from "@/components/admin/PasswordInput";
import { saveLandlordAction } from "./actions";

export function LandlordForm({ landlord, markupPct, clientPct }: { landlord?: Landlord; markupPct: number; clientPct: number }) {
  const [state, action] = useActionState(saveLandlordAction, undefined);
  const errors = state?.fieldErrors ?? {};
  const v = useValues(state);
  const [mode, setMode] = useState<LandlordMode>(() => (v.text("management_mode", landlord?.management_mode ?? "delegated") === "direct" ? "direct" : "delegated"));
  const info = LANDLORD_MODES[mode];
  const direct = mode === "direct";

  return (
    <form action={action} className="panel form-panel" noValidate>
      {landlord && <input type="hidden" name="id" value={landlord.id} />}
      <FormError state={state} />

      <h3 className="form-section-title">Type de client</h3>
      <input type="hidden" name="management_mode" value={mode} />
      <div className="mode-switch-row">
        <span className={!direct ? "is-on" : ""}>Mandat complet AlmaDwell</span>
        <button type="button" role="switch" aria-checked={direct} aria-label="Client responsable (encaisse lui-même le loyer)"
          className="mode-switch" onClick={() => setMode(direct ? "delegated" : "direct")}>
          <span aria-hidden="true" />
        </button>
        <span className={direct ? "is-on" : ""}>Client responsable</span>
      </div>
      <div className={`mode-card mode-${mode}`} aria-live="polite">
        <strong>{info.label}</strong>
        <p>{info.summary}</p>
        <ul>
          <li><Check size={14} aria-hidden="true" />{info.rentFlow}</li>
          <li><Check size={14} aria-hidden="true" />{info.studentAccess}</li>
          <li><Check size={14} aria-hidden="true" />Portail : page Finances, contrat avec AlmaDwell et contrats avec les étudiants.</li>
          {!direct && <li><X size={14} aria-hidden="true" />Pas de contact direct avec l’étudiant : AlmaDwell s’occupe de tout.</li>}
        </ul>
        {landlord && landlord.management_mode !== mode && (
          <p className="notice notice-info">Les baux déjà créés gardent leur fonctionnement. Le nouveau type s’applique aux prochains baux et à ce que le client voit sur son portail.</p>
        )}
      </div>
      <p className="notice notice-info mode-share">
        Part AlmaDwell (<Link href="/settings">Réglages</Link>) : {markupPct} % ajouté au prix saisi pour l’étudiant + {clientPct} % retenu sur le prix saisi du client.
        {direct ? " Le client encaisse le prix affiché et verse à AlmaDwell les deux parts." : " AlmaDwell encaisse le prix affiché et verse au client son prix saisi moins le pourcentage client."}
      </p>
      <div className="form-grid">
        <Field label={direct ? "Banque du client" : "Banque du client *"} name="bank_name" error={errors.bank_name}>
          <input id="bank_name" name="bank_name" defaultValue={v.text("bank_name", landlord?.bank_name)} placeholder="BIAT" />
        </Field>
        <Field label={direct ? "RIB du client" : "RIB du client *"} name="rib" error={errors.rib}
          hint={direct ? "Optionnel : le client encaisse lui-même ses loyers." : "20 chiffres. AlmaDwell y verse chaque mois le prix saisi."}>
          <input id="rib" name="rib" inputMode="numeric" defaultValue={v.text("rib", landlord?.rib)} placeholder="08 006 0001234567890 25" />
        </Field>
      </div>

      <h3 className="form-section-title">Identité</h3>
      <div className="form-grid">
        <Field label="Nom complet *" name="full_name" error={errors.full_name}>
          <input id="full_name" name="full_name" defaultValue={v.text("full_name", landlord?.full_name)} placeholder="Karim Ben Ali" required />
        </Field>
        <Field label="Société (optionnel)" name="company_name">
          <input id="company_name" name="company_name" defaultValue={v.text("company_name", landlord?.company_name)} placeholder="Agence, résidence…" />
        </Field>
        <Field label="CIN / identifiant (optionnel)" name="national_id">
          <input id="national_id" name="national_id" defaultValue={v.text("national_id", landlord?.national_id)} placeholder="08123456" />
        </Field>
        <Field label="Matricule fiscal (optionnel)" name="tax_id" error={errors.tax_id} hint="Pour une société ou un propriétaire professionnel.">
          <input id="tax_id" name="tax_id" defaultValue={v.text("tax_id", landlord?.tax_id)} placeholder="1234567/A/M/000" />
        </Field>
      </div>

      <h3 className="form-section-title">Contact</h3>
      <div className="form-grid">
        <Field label="Téléphone *" name="phone" error={errors.phone}>
          <input id="phone" name="phone" type="tel" defaultValue={v.text("phone", landlord?.phone)} placeholder="+216 22 111 222" required />
        </Field>
        <Field label="Email" name="email" error={errors.email} hint="Sert aussi d’identifiant pour le portail client.">
          <input id="email" name="email" type="email" defaultValue={v.text("email", landlord?.email)} placeholder="karim@email.com" />
        </Field>
        <Field label="Adresse" name="address" wide>
          <input id="address" name="address" defaultValue={v.text("address", landlord?.address)} placeholder="Rue, quartier, ville" />
        </Field>
        <Field label="Notes internes" name="notes" wide>
          <textarea id="notes" name="notes" rows={3} defaultValue={v.text("notes", landlord?.notes)} placeholder="Disponibilités, préférences de contact…" />
        </Field>
      </div>

      <h3 className="form-section-title">Accès au portail client</h3>
      <div className="form-grid">
        <Field label={landlord?.user_id ? "Nouveau mot de passe" : "Mot de passe du portail"} name="portal_password" error={errors.portal_password}
          hint={landlord?.user_id ? "Accès actif. Laisse vide pour garder le mot de passe actuel." : "Laisse vide si ce client n’a pas besoin du portail. 8 caractères minimum."}>
          <PasswordInput id="portal_password" name="portal_password" autoComplete="new-password" minLength={8} placeholder="••••••••" />
        </Field>
        <p className="field-hint inline-link">Le client se connecte sur <b>/client/login</b> avec son e-mail et ce mot de passe, sans code.</p>
      </div>

      <div className="form-footer">
        <Checkbox name="is_active" label="Client actif" defaultChecked={v.checked("is_active", landlord?.is_active ?? true)} />
        <div className="form-actions">
          <Link href={landlord ? `/landlords/${landlord.id}` : "/landlords"} className="button-outline">Annuler</Link>
          <SubmitButton>{landlord ? "Enregistrer" : "Créer le client"}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
