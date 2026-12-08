"use client";

import { useActionState, useState } from "react";
import { Select } from "@/components/admin/Select";
import Link from "next/link";
import type { Faculty } from "@/lib/catalog-shared";
import { Checkbox, Field, FormError, SubmitButton, useValues } from "@/components/admin/FormKit";
import { saveFacultyAction } from "./actions";

export type FacultyOrderItem = { id: string; label: string };

// `order`: every faculty in its current display order (the one being edited included).
export function FacultyForm({ faculty, order }: { faculty?: Faculty; order: FacultyOrderItem[] }) {
  const [state, action] = useActionState(saveFacultyAction, undefined);
  const errors = state?.fieldErrors ?? {};
  const v = useValues(state);
  const [partner, setPartner] = useState(v.checked("is_partner", faculty?.is_partner ?? false));
  const others = order.filter((item) => item.id !== faculty?.id);
  const savedIndex = faculty ? order.findIndex((item) => item.id === faculty.id) : -1;
  const [position, setPosition] = useState(v.text("position", savedIndex >= 0 ? savedIndex + 1 : others.length + 1));
  const [label, setLabel] = useState(v.text("short_name", faculty?.short_name ?? faculty?.name));
  const index = Math.min(Math.max(Number(position) - 1, 0), others.length);
  const preview = [...others.slice(0, index), { id: "", label: label || (faculty ? faculty.name : "Nouvelle faculté") }, ...others.slice(index)];

  return (
    <form action={action} className="panel form-panel" noValidate>
      {faculty && <input type="hidden" name="id" value={faculty.id} />}
      <input type="hidden" name="image_url" value={faculty?.image_url ?? ""} />
      <FormError state={state} />

      <h3 className="form-section-title">Faculté</h3>
      <div className="form-grid">
        <Field label="Nom complet *" name="name" error={errors.name} wide>
          <input id="name" name="name" defaultValue={v.text("name", faculty?.name)} placeholder="Faculté des Sciences de Tunis" required />
        </Field>
        <Field label="Nom court *" name="short_name" error={errors.short_name} hint="Affiché aux étudiants : « près de FST »">
          <input id="short_name" name="short_name" defaultValue={v.text("short_name", faculty?.short_name)} placeholder="FST" required
            onChange={(event) => setLabel(event.target.value.trim())} />
        </Field>
        <Field label="Ville" name="city">
          <input id="city" name="city" defaultValue={v.text("city", faculty?.city ?? "Tunis")} />
        </Field>
      </div>

      <h3 className="form-section-title">Partenariat</h3>
      <label className="check-chip partner-toggle">
        <input type="checkbox" name="is_partner" checked={partner} onChange={(event) => setPartner(event.target.checked)} />
        <span>★ Faculté partenaire</span>
      </label>
      <p className="field-hint">Les étudiants voient une étoile sur cette faculté. Ceux dont la faculté est vérifiée ont une réduction sur leur loyer pendant les premiers mois du bail, payée par AlmaDwell.</p>
      {partner && (
        <div className="form-grid">
          <Field label="Réduction sur le loyer (%) *" name="partner_discount_pct" error={errors.partner_discount_pct} hint="Appliquée au loyer payé par l’étudiant.">
            <input id="partner_discount_pct" name="partner_discount_pct" type="number" inputMode="decimal" min={0.5} max={100} step={0.5}
              defaultValue={v.text("partner_discount_pct", faculty?.partner_discount_pct ?? "")} placeholder="10" required />
          </Field>
          <Field label="Nombre de mois de réduction *" name="partner_discount_months" error={errors.partner_discount_months} hint="À partir du premier mois du bail (1 à 24).">
            <input id="partner_discount_months" name="partner_discount_months" type="number" min={1} max={24} step={1}
              defaultValue={v.text("partner_discount_months", faculty?.partner_discount_months ?? "")} placeholder="3" required />
          </Field>
        </div>
      )}

      <h3 className="form-section-title">Photo</h3>
      <div className="form-grid">
        {faculty?.image_url && (
          <div className="form-field">
            <span className="field-label-text">Photo actuelle</span>
            <span className="thumb large" style={{ backgroundImage: `url('${faculty.image_url}')`, backgroundPosition: faculty.image_position }} role="img" aria-label={faculty.name} />
          </div>
        )}
        <Field label={faculty?.image_url ? "Remplacer la photo" : "Photo"} name="image" error={errors.image} hint="JPG, PNG ou WebP, 3 Mo maximum">
          <input id="image" name="image" type="file" accept="image/jpeg,image/png,image/webp" />
        </Field>
      </div>

      <h3 className="form-section-title">Ordre d’affichage</h3>
      <div className="form-grid">
        <Field label="Position dans l’application" name="position" hint="Les facultés à partir de cette position descendent d’un rang.">
          <Select id="position" name="position" value={String(index + 1)} onChange={(event) => setPosition(event.target.value)}>
            {preview.map((_, slot) => (
              <option key={slot} value={String(slot + 1)}>
                {slot === 0 ? "1 · En premier" : slot === others.length ? `${slot + 1} · En dernier` : `${slot + 1} · Après ${others[slot - 1].label}`}
              </option>
            ))}
          </Select>
        </Field>
        <div className="form-field">
          <span className="field-label-text">Aperçu de l’ordre</span>
          <ol className="order-preview" aria-label="Aperçu de l’ordre d’affichage">
            {preview.map((item, slot) => (
              <li key={item.id || "current"} className={item.id ? undefined : "is-current"}>
                <span className="order-preview-rank">{slot + 1}</span>
                <span className="order-preview-name">{item.label}</span>
                {!item.id && <span className="order-preview-tag">{faculty ? "Cette faculté" : "Nouvelle"}</span>}
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="form-footer">
        <Checkbox name="is_active" label="Visible dans l’application" defaultChecked={v.checked("is_active", faculty?.is_active ?? true)} />
        <div className="form-actions">
          <Link href="/universities" className="button-outline">Annuler</Link>
          <SubmitButton>{faculty ? "Enregistrer" : "Ajouter la faculté"}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
