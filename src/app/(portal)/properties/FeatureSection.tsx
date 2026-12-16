"use client";

import { useState, useTransition } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { confirmDialog, notify } from "@/components/FeedbackHost";
import type { Feature, FEATURE_KINDS } from "@/lib/catalog-shared";
import { FeatureIcon } from "@/components/admin/FeatureIcon";
import { QuickFeatureDialog } from "./QuickDialogs";
import { quickDeleteFeatureAction, quickFeatureUsageAction } from "./quick-actions";

type Kind = (typeof FEATURE_KINDS)[number];

type Props = {
  kind: Kind;
  features: Feature[];
  selected: string[];
  valueFor: (id: string) => string;
  errors: Record<string, string>;
};

// One list on the house form: tick an item to turn it on, then fill its value.
// "Ajouter …" opens a popup; the new item is added to the list (already ticked) without reloading.
export function FeatureSection({ kind, features, selected, valueFor, errors }: Props) {
  const [added, setAdded] = useState<Feature[]>([]);
  const [open, setOpen] = useState(false);
  const [removed, setRemoved] = useState<Set<string>>(() => new Set());
  // The quick-create action revalidates the page: a new item can come back in `features` too, so dedupe by id.
  const visible = [...new Map([...features.filter((feature) => feature.is_active || selected.includes(feature.id)), ...added]
    .map((feature) => [feature.id, feature])).values()]
    .filter((feature) => !removed.has(feature.id));
  const addedIds = new Set(added.map((feature) => feature.id));

  return (
    <>
      <div className="form-section-heading">
        <h3 className="form-section-title">{kind.label}</h3>
        <button type="button" className="button-outline button-small" onClick={() => setOpen(true)}><Plus size={14} aria-hidden="true" />{kind.add}</button>
      </div>
      {visible.length === 0
        ? <p className="field-hint">Aucun élément pour le moment : utilise « {kind.add} ».</p>
        : (
          <div className="feature-grid">
            {visible.map((feature) => (
              <FeatureRow key={feature.id} feature={feature} kind={kind} initiallyOn={selected.includes(feature.id) || addedIds.has(feature.id)} value={valueFor(feature.id)} error={errors[`feature_${feature.id}`]}
                onDeleted={() => setRemoved((current) => new Set(current).add(feature.id))} />
            ))}
          </div>
        )}
      {open && <QuickFeatureDialog kind={kind} onClose={() => setOpen(false)} onCreated={(feature) => { setAdded((list) => [...list, feature]); setOpen(false); }} />}
    </>
  );
}

function FeatureRow({ feature, kind, initiallyOn, value, error, onDeleted }: { feature: Feature; kind: Kind; initiallyOn: boolean; value: string; error?: string; onDeleted: () => void }) {
  const [on, setOn] = useState(initiallyOn);
  const [deleting, startDelete] = useTransition();
  const valueName = `feature_value_${feature.id}`;

  function remove() {
    startDelete(async () => {
      const houses = await quickFeatureUsageAction(feature.id);
      const ok = await confirmDialog({
        title: `Supprimer « ${feature.name} » ?`,
        message: houses > 0
          ? `Elle sera supprimée de la liste et retirée de ${houses} maison${houses > 1 ? "s" : ""} qui l’utilise${houses > 1 ? "nt" : ""}.`
          : "Elle sera supprimée de la liste. Aucune maison ne l’utilise.",
        confirmLabel: "Supprimer",
        tone: "danger",
      });
      if (!ok) return;
      const result = await quickDeleteFeatureAction(feature.id);
      if (result.ok) {
        notify.success(`« ${feature.name} » supprimée.`);
        onDeleted();
      } else {
        notify.error(result.error);
      }
    });
  }

  return (
    <div className={`feature-row ${on ? "is-on" : ""} ${error ? "has-error" : ""}`}>
      <label className="feature-toggle">
        <input type="checkbox" name="features" value={feature.id} checked={on} onChange={(event) => setOn(event.target.checked)} />
        <span className="feature-icon"><FeatureIcon name={feature.icon} size={16} /></span>
        <span className="feature-name">{feature.name}{!feature.is_active && <small> (masquée)</small>}</span>
      </label>
      <button type="button" className="feature-delete" onClick={remove} disabled={deleting}
        aria-label={`Supprimer « ${feature.name} » de la liste`} title="Supprimer de la liste">
        {deleting ? <Loader2 className="spin" size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
      </button>
      {on && kind.input !== "none" && (
        <span className="feature-value">
          <label htmlFor={valueName} className="sr-only">{kind.valueLabel} · {feature.name}</label>
          <input
            id={valueName}
            name={valueName}
            defaultValue={value}
            type={kind.input === "minutes" ? "number" : "text"}
            min={kind.input === "minutes" ? 0 : undefined}
            max={kind.input === "minutes" ? 999 : undefined}
            maxLength={120}
            placeholder={kind.input === "minutes" ? "5" : kind.input === "optional" ? "Optionnel" : "Valeur"}
          />
          {kind.input === "minutes" && <span className="feature-suffix">min</span>}
        </span>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}
