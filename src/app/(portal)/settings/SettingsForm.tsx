"use client";

import { useActionState } from "react";
import { Field, FormError, SubmitButton, useValues } from "@/components/admin/FormKit";
import { saveSettingsAction } from "./actions";

export type AppSettings = { company_bank_name: string; company_rib: string; visit_fee_tnd: number; listing_markup_pct: number; updated_at: string | null };

export function SettingsForm({ settings }: { settings: AppSettings }) {
  const [state, action] = useActionState(saveSettingsAction, undefined);
  const errors = state?.fieldErrors ?? {};
  const v = useValues(state);

  return (
    <form action={action} className="panel form-panel" noValidate>
      <FormError state={state} />

      <h3 className="form-section-title">Coordonnées bancaires</h3>
      <div className="form-grid">
        <Field label="Nom de la banque *" name="company_bank_name" error={errors.company_bank_name} hint="Affiché aux étudiants avec le RIB.">
          <input id="company_bank_name" name="company_bank_name" defaultValue={v.text("company_bank_name", settings.company_bank_name)} placeholder="BIAT" required />
        </Field>
        <Field label="RIB de la société *" name="company_rib" error={errors.company_rib} hint="20 chiffres. Les étudiants l’utilisent pour l’Instant Booking.">
          <input id="company_rib" name="company_rib" inputMode="numeric" defaultValue={v.text("company_rib", settings.company_rib)} placeholder="08 006 0001234567890 25" required />
        </Field>
      </div>

      <h3 className="form-section-title">Prix des maisons</h3>
      <div className="form-grid">
        <Field label="Pourcentage Nestora sur chaque maison (%) *" name="listing_markup_pct" error={errors.listing_markup_pct}
          hint="Ajouté au prix saisi de chaque maison. Les étudiants voient et paient le prix + ce pourcentage ; toutes les formules du site l’utilisent. Le modifier recalcule le prix de toutes les maisons.">
          <input id="listing_markup_pct" name="listing_markup_pct" type="number" inputMode="decimal" min={0} max={100} step={0.5} defaultValue={v.text("listing_markup_pct", settings.listing_markup_pct)} required />
        </Field>
      </div>

      <h3 className="form-section-title">Visites</h3>
      <div className="form-grid">
        <Field label="Frais d’une visite (TND) *" name="visit_fee_tnd" error={errors.visit_fee_tnd}
          hint="Chaque étudiant a 3 visites gratuites. Une visite annulée avant le rendez-vous ne compte pas ; une visite effectuée sans location compte. Au-delà, chaque demande coûte ce montant.">
          <input id="visit_fee_tnd" name="visit_fee_tnd" type="number" min={0} max={10000} step={1} defaultValue={v.text("visit_fee_tnd", settings.visit_fee_tnd)} required />
        </Field>
      </div>

      <div className="form-actions">
        <SubmitButton>Enregistrer les réglages</SubmitButton>
      </div>
    </form>
  );
}
