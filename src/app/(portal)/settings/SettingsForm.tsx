"use client";

import { useActionState, useState } from "react";
import { Field, FormError, SubmitButton, useValues } from "@/components/admin/FormKit";
import { saveSettingsAction } from "./actions";

export type AppSettings = {
  company_bank_name: string; company_rib: string; visit_fee_tnd: number; listing_markup_pct: number; client_commission_pct: number;
  start_wallet: number; referral_owner_reward: number; referral_user_reward: number; updated_at: string | null;
};

export function SettingsForm({ settings }: { settings: AppSettings }) {
  const [state, action] = useActionState(saveSettingsAction, undefined);
  const errors = state?.fieldErrors ?? {};
  const v = useValues(state);
  const [studentPct, setStudentPct] = useState(v.text("listing_markup_pct", settings.listing_markup_pct));
  const [clientPct, setClientPct] = useState(v.text("client_commission_pct", settings.client_commission_pct));
  const pct = (value: string) => { const n = Number(value.replace(",", ".")); return Number.isFinite(n) && n >= 0 ? n : 0; };
  const example = 500;
  const studentPays = Math.round(example * (100 + pct(studentPct)) / 100);
  const clientGets = Math.round(example * (100 - pct(clientPct))) / 100;
  const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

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

      <h3 className="form-section-title">Pourcentages AlmaDwell</h3>
      <div className="form-grid">
        <Field label="Pourcentage étudiant (%) *" name="listing_markup_pct" error={errors.listing_markup_pct}
          hint="Ajouté au prix saisi de chaque maison : l’étudiant voit et paie le prix + ce pourcentage. Le modifier recalcule le prix affiché de toutes les maisons.">
          <input id="listing_markup_pct" name="listing_markup_pct" type="number" inputMode="decimal" min={0} max={100} step={0.5} value={studentPct} onChange={(event) => setStudentPct(event.target.value)} required />
        </Field>
        <Field label="Pourcentage client (%) *" name="client_commission_pct" error={errors.client_commission_pct}
          hint="Retenu sur le prix saisi : le propriétaire reçoit le prix − ce pourcentage. S’applique aux nouveaux baux et contrats ; les baux existants gardent leur taux.">
          <input id="client_commission_pct" name="client_commission_pct" type="number" inputMode="decimal" min={0} max={99} step={0.5} value={clientPct} onChange={(event) => setClientPct(event.target.value)} required />
        </Field>
      </div>
      <p className="notice notice-info rates-example">
        Exemple pour une maison saisie à <strong>{example} TND</strong> : l’étudiant paie <strong>{nf.format(studentPays)} TND</strong>,
        le client reçoit <strong>{nf.format(clientGets)} TND</strong>, AlmaDwell garde <strong>{nf.format(studentPays - clientGets)} TND</strong>.
      </p>

      <h3 className="form-section-title">Visites</h3>
      <div className="form-grid">
        <Field label="Frais d’une visite (TND) *" name="visit_fee_tnd" error={errors.visit_fee_tnd}
          hint="Chaque étudiant a 3 visites gratuites. Une visite annulée avant le rendez-vous ne compte pas ; une visite effectuée sans location compte. Au-delà, chaque demande coûte ce montant.">
          <input id="visit_fee_tnd" name="visit_fee_tnd" type="number" min={0} max={10000} step={1} defaultValue={v.text("visit_fee_tnd", settings.visit_fee_tnd)} required />
        </Field>
      </div>

      <h3 className="form-section-title">Portefeuille &amp; parrainage</h3>
      <div className="form-grid">
        <Field label="Montant de départ du portefeuille (TND) *" name="start_wallet" error={errors.start_wallet}
          hint="Crédité une seule fois, à la création du portefeuille de chaque nouvel étudiant (les clients et l’équipe n’ont pas de portefeuille). 0 = aucun montant de départ. Le modifier ne change pas les portefeuilles déjà créés.">
          <input id="start_wallet" name="start_wallet" type="number" inputMode="decimal" min={0} max={10000} step={0.5} defaultValue={v.text("start_wallet", settings.start_wallet)} required />
        </Field>
        <Field label="Gain du parrain (TND) *" name="referral_owner_reward" error={errors.referral_owner_reward}
          hint="Crédité au propriétaire du code quand un étudiant loue avec ce code, dès que le paiement de réservation est confirmé.">
          <input id="referral_owner_reward" name="referral_owner_reward" type="number" inputMode="decimal" min={0} max={10000} step={0.5} defaultValue={v.text("referral_owner_reward", settings.referral_owner_reward)} required />
        </Field>
        <Field label="Gain de l’étudiant qui utilise le code (TND) *" name="referral_user_reward" error={errors.referral_user_reward}
          hint="Crédité à l’étudiant qui saisit le code lors de sa location, au même moment. Un étudiant ne peut utiliser qu’un seul code, jamais le sien.">
          <input id="referral_user_reward" name="referral_user_reward" type="number" inputMode="decimal" min={0} max={10000} step={0.5} defaultValue={v.text("referral_user_reward", settings.referral_user_reward)} required />
        </Field>
      </div>

      <div className="form-actions">
        <SubmitButton>Enregistrer les réglages</SubmitButton>
      </div>
    </form>
  );
}
