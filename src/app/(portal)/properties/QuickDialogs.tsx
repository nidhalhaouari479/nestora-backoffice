"use client";

import { useState, useTransition } from "react";
import type { Feature, FEATURE_KINDS, LandlordMode } from "@/lib/catalog-shared";
import { LANDLORD_MODES } from "@/lib/landlord-shared";
import { QuickModal } from "@/components/admin/QuickModal";
import { FEATURE_ICONS, FeatureIcon } from "@/components/admin/FeatureIcon";
import { quickCreateFeatureAction, quickCreateLandlordAction, type QuickLandlord } from "./quick-actions";

function QuickField({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className={`form-field ${error ? "has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? <p className="field-error" role="alert">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

// New client from the house form. The full record (portal access, address…) can be completed later on the Clients page.
export function QuickLandlordDialog({ onCreated, onClose }: { onCreated: (landlord: QuickLandlord) => void; onClose: () => void }) {
  const [form, setForm] = useState({ full_name: "", phone: "", email: "", bank_name: "", rib: "" });
  const [mode, setMode] = useState<LandlordMode>("delegated");
  const [result, setResult] = useState<{ error?: string; fieldErrors?: Record<string, string> }>({});
  const [busy, startTransition] = useTransition();
  const direct = mode === "direct";
  const errors = result.fieldErrors ?? {};
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: event.target.value });

  function submit() {
    startTransition(async () => {
      const response = await quickCreateLandlordAction({ ...form, management_mode: mode });
      if (response.ok) onCreated(response.item);
      else setResult(response);
    });
  }

  return (
    <QuickModal title="Nouveau client" description="Il sera sélectionné pour cette maison. Tu pourras compléter sa fiche (accès portail, adresse…) plus tard."
      busy={busy} error={result.error} submitLabel="Créer le client" onSubmit={submit} onClose={onClose}>
      <div className="mode-switch-row">
        <span className={!direct ? "is-on" : ""}>Mandat complet AlmaDwell</span>
        <button type="button" role="switch" aria-checked={direct} aria-label="Client responsable (encaisse lui-même le loyer)"
          className="mode-switch" onClick={() => setMode(direct ? "delegated" : "direct")}><span aria-hidden="true" /></button>
        <span className={direct ? "is-on" : ""}>Client responsable</span>
      </div>
      <p className="field-hint quick-mode-hint">{LANDLORD_MODES[mode].summary}</p>
      <div className="form-grid">
        <QuickField id="q_full_name" label="Nom complet *" error={errors.full_name}>
          <input id="q_full_name" value={form.full_name} onChange={set("full_name")} placeholder="Karim Ben Ali" />
        </QuickField>
        <QuickField id="q_phone" label="Téléphone *" error={errors.phone}>
          <input id="q_phone" type="tel" value={form.phone} onChange={set("phone")} placeholder="+216 22 111 222" />
        </QuickField>
        <QuickField id="q_email" label="Email" error={errors.email}>
          <input id="q_email" type="email" value={form.email} onChange={set("email")} placeholder="karim@email.com" />
        </QuickField>
        <QuickField id="q_bank" label={direct ? "Banque" : "Banque *"} error={errors.bank_name}>
          <input id="q_bank" value={form.bank_name} onChange={set("bank_name")} placeholder="BIAT" />
        </QuickField>
        <QuickField id="q_rib" label={direct ? "RIB" : "RIB *"} error={errors.rib} hint={direct ? "Optionnel." : "20 chiffres : AlmaDwell y verse le prix saisi."}>
          <input id="q_rib" inputMode="numeric" value={form.rib} onChange={set("rib")} placeholder="08 006 0001234567890 25" />
        </QuickField>
      </div>
    </QuickModal>
  );
}

type Kind = (typeof FEATURE_KINDS)[number];

// New item (équipement, proximité, condition, mise en avant) added to the list without leaving the page.
export function QuickFeatureDialog({ kind, onCreated, onClose }: { kind: Kind; onCreated: (feature: Feature) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("check");
  const [result, setResult] = useState<{ error?: string; fieldErrors?: Record<string, string> }>({});
  const [busy, startTransition] = useTransition();
  const errors = result.fieldErrors ?? {};

  function submit() {
    startTransition(async () => {
      const response = await quickCreateFeatureAction({ kind: kind.value, name, icon });
      if (response.ok) onCreated(response.item);
      else setResult(response);
    });
  }

  return (
    <QuickModal title={kind.add} description="Il apparaît tout de suite dans la liste, déjà coché pour cette maison."
      busy={busy} error={result.error} submitLabel="Ajouter" onSubmit={submit} onClose={onClose}>
      <QuickField id="q_feature_name" label="Nom *" error={errors.name}>
        <input id="q_feature_name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Machine à laver" />
      </QuickField>
      <div className={`form-field quick-icons ${errors.icon ? "has-error" : ""}`}>
        <span className="field-label-text">Icône *</span>
        <div className="icon-picker" role="radiogroup" aria-label="Icône">
          {Object.entries(FEATURE_ICONS).map(([key, { label }]) => (
            <button key={key} type="button" role="radio" aria-checked={icon === key} title={label}
              className={`icon-option ${icon === key ? "is-selected" : ""}`} onClick={() => setIcon(key)}>
              <FeatureIcon name={key} size={20} />
              <span className="sr-only">{label}</span>
            </button>
          ))}
        </div>
        {errors.icon && <p className="field-error" role="alert">{errors.icon}</p>}
      </div>
    </QuickModal>
  );
}
