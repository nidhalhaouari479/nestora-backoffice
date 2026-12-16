"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";
import { Check, ClipboardList, Eye, EyeOff, HelpCircle, History, Image as ImageIcon, MapPin, PenLine, Plus, ShieldCheck, Trash2, Users, X } from "lucide-react";
import { notify } from "@/components/FeedbackHost";
import { ActionDialog, FieldBox } from "@/components/admin/ActionDialog";
import { EXTRA_INFO_LIMITS, REVIEW_CHECKS, type ExtraInfo, type ReviewCheckKey, type ReviewChecks } from "@/lib/listing-review-shared";
import type { ActionState } from "@/lib/forms";
import { publishListingAction, reviewListingAction, saveExtraInfoAction, saveInspectionAction, setReviewCheckAction } from "../../verification-actions";

const ICONS = { address: MapPin, details: ClipboardList, photos: ImageIcon, terms: Users, physical: ShieldCheck } as const;

type Inspection = { by: string | null; date: string | null; notes: string | null };

const value = (state: ActionState, key: string, fallback = "") => (state?.values?.[key] as string | undefined) ?? fallback;

// The 5 checks. Editable only while the review is « En attente ».
export function ReviewChecklist({ id, checks, editable, inspection, today }: {
  id: string; checks: ReviewChecks; editable: boolean; inspection: Inspection; today: string;
}) {
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(checks, (current, [key, next]: [ReviewCheckKey, boolean]) => ({ ...current, [key]: next }));

  const toggle = (key: ReviewCheckKey) => {
    if (!editable || pending) return;
    const next = !shown[key];
    startTransition(async () => {
      setShown([key, next]);
      const result = await setReviewCheckAction(id, key, next);
      if (result.error) notify.error(result.error);
    });
  };

  return (
    <ul className="review-list">
      {REVIEW_CHECKS.map((check) => {
        const Icon = ICONS[check.key];
        const checked = Boolean(shown[check.key]);
        return (
          <li key={check.key} className={`review-item${checked ? " checked" : ""}${editable ? "" : " disabled"}`}>
            <button type="button" role="checkbox" aria-checked={checked} aria-disabled={!editable} className="review-toggle" onClick={() => toggle(check.key)}>
              <span className="review-icon"><Icon size={17} aria-hidden="true" /></span>
              <span className="review-text">
                <strong>{check.label}</strong>
                <small>{check.desc}</small>
              </span>
              <span className="review-box" aria-hidden="true">{checked && <Check size={14} />}</span>
            </button>
            {check.key === "physical" && (
              <div className="review-extra">
                {inspection.date && <small>Contrôle : {inspection.date} · {inspection.by}</small>}
                {editable && <InspectionDialog id={id} inspection={inspection} today={today} />}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function InspectionDialog({ id, inspection, today }: { id: string; inspection: Inspection; today: string }) {
  return (
    <ActionDialog label={<><ClipboardList size={14} aria-hidden="true" />{inspection.date ? "Voir / mettre à jour le contrôle" : "Enregistrer le contrôle terrain"}</>}
      buttonClass="button-outline button-small" title="Contrôle physique de la maison"
      description="Consigner le contrôle du logement réellement proposé." action={saveInspectionAction}
      submitLabel={<><Check size={16} aria-hidden="true" />Valider le contrôle</>}
      footerNote="Les trois éléments sont obligatoires.">
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="id" value={id} />
          <FieldBox label="Contrôleur *" htmlFor="i-by">
            <input id="i-by" name="inspection_by" maxLength={80} placeholder="Prénom Nom" defaultValue={value(state, "inspection_by", inspection.by ?? "")} />
          </FieldBox>
          <FieldBox label="Date du contrôle *" htmlFor="i-date">
            <input id="i-date" name="inspection_date" type="date" max={today} defaultValue={value(state, "inspection_date", inspection.date ?? today)} />
          </FieldBox>
          <FieldBox label="Compte rendu court *" htmlFor="i-notes" wide hint="Le contrôle reste modifiable pendant la revue.">
            <textarea id="i-notes" name="inspection_notes" rows={3} maxLength={500} placeholder="Ex. : conformité vérifiée, état général correct…" defaultValue={value(state, "inspection_notes", inspection.notes ?? "")} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}

// Informations complémentaires: as many « clé / valeur » lines as needed. The rows live in local state, so
// the typed values stay in place when the server returns an error.
export function ExtraInfoDialog({ id, items }: { id: string; items: ExtraInfo[] }) {
  return (
    <ActionDialog label={items.length ? <><PenLine size={14} aria-hidden="true" />Modifier</> : <><Plus size={14} aria-hidden="true" />Ajouter</>}
      buttonClass="button-outline button-small" wide title="Informations complémentaires"
      description="Ajoutez autant de lignes clé / valeur que nécessaire (ex. : Étage → 2e, Internet → Fibre)."
      action={saveExtraInfoAction} submitLabel={<><Check size={16} aria-hidden="true" />Enregistrer</>}
      footerNote="Les lignes vides sont ignorées. La modification est notée dans l’historique.">
      {() => <ExtraInfoRows id={id} items={items} />}
    </ActionDialog>
  );
}

type Row = ExtraInfo & { key: number };

function ExtraInfoRows({ id, items }: { id: string; items: ExtraInfo[] }) {
  const [rows, setRows] = useState<Row[]>(() => (items.length ? items : [{ label: "", value: "" }]).map((row, index) => ({ ...row, key: index })));
  const nextKey = useRef(items.length + 1);
  const full = rows.length >= EXTRA_INFO_LIMITS.rows;

  const update = (key: number, field: "label" | "value", next: string) => setRows((current) => current.map((row) => (row.key === key ? { ...row, [field]: next } : row)));
  const remove = (key: number) => setRows((current) => current.filter((row) => row.key !== key));
  const add = () => {
    if (full) return;
    const key = nextKey.current++;
    setRows((current) => [...current, { label: "", value: "", key }]);
  };

  return (
    <div className="form-field wide kv-editor">
      <input type="hidden" name="id" value={id} />
      {rows.length > 0 && <div className="kv-head" aria-hidden="true"><span>Clé</span><span>Valeur</span></div>}
      {rows.map((row, index) => (
        <div key={row.key} className="kv-row">
          <input name="label" aria-label={`Clé ${index + 1}`} maxLength={EXTRA_INFO_LIMITS.label} placeholder="Ex. : Étage"
            value={row.label} onChange={(event) => update(row.key, "label", event.target.value)} />
          <input name="value" aria-label={`Valeur ${index + 1}`} maxLength={EXTRA_INFO_LIMITS.value} placeholder="Ex. : 2e étage avec ascenseur"
            value={row.value} onChange={(event) => update(row.key, "value", event.target.value)} />
          <button type="button" className="kv-remove" onClick={() => remove(row.key)} aria-label={`Supprimer la ligne ${index + 1}`} title="Supprimer la ligne">
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
      ))}
      {rows.length === 0 && <p className="field-hint">Aucune ligne : enregistrer supprimera toutes les informations complémentaires.</p>}
      <button type="button" className="button-outline button-small kv-add" onClick={add} disabled={full}>
        <Plus size={14} aria-hidden="true" />Ajouter une ligne
      </button>
      {full && <p className="field-hint">{EXTRA_INFO_LIMITS.rows} lignes maximum.</p>}
    </div>
  );
}

function ReasonField({ name, label, placeholder, state, hint }: { name: string; label: string; placeholder: string; state: ActionState; hint?: string }) {
  return (
    <FieldBox label={label} htmlFor={`r-${name}`} error={state?.fieldErrors?.[name]} hint={hint ?? "10 caractères minimum. Le motif est enregistré dans l’historique."} wide>
      <textarea id={`r-${name}`} name={name} rows={3} maxLength={500} placeholder={placeholder} defaultValue={value(state, name)} />
    </FieldBox>
  );
}

// Approuver / Demander une précision / Rejeter (review open) or Réexaminer (decision taken).
export function DecisionButtons({ id, reviewing, allChecked, published }: { id: string; reviewing: boolean; allChecked: boolean; published: boolean }) {
  if (!reviewing) {
    return (
      <ActionDialog label={<><History size={16} aria-hidden="true" />Réexaminer la maison</>} buttonClass="button-outline full-width"
        title="Réexaminer la maison" description="La vérification repasse « En attente » : les contrôles redeviennent modifiables."
        action={reviewListingAction} submitLabel="Réouvrir le contrôle">
        {(state) => (
          <div className="form-grid">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="decision" value="reopen" />
            {published && <p className="notice notice-error form-field wide">La maison est publiée : elle sera dépubliée jusqu’à une nouvelle approbation.</p>}
            <ReasonField name="note" label="Pourquoi réexaminer ?" placeholder="Ex. : changement d’adresse, nouvelles photos…" state={state} hint="Facultatif. Enregistré dans l’historique." />
          </div>
        )}
      </ActionDialog>
    );
  }

  return (
    <div className="decision-buttons">
      <ActionDialog label={<><Check size={16} aria-hidden="true" />Approuver la vérification</>} buttonClass="button-dark full-width"
        disabled={!allChecked} buttonTitle={allChecked ? undefined : "Valide d’abord les 5 contrôles"}
        title="Approuver la vérification" description="Confirmez que les informations et le contrôle physique ont été examinés."
        action={reviewListingAction} submitLabel={<><Check size={16} aria-hidden="true" />Confirmer l’approbation</>}>
        {() => (
          <>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="decision" value="approve" />
            <p className="notice notice-info"><ShieldCheck size={16} aria-hidden="true" /><span><strong>5 contrôles validés.</strong> Cette décision approuve la maison. Elle ne la publie pas automatiquement : l’éligibilité complète est contrôlée au moment de publier.</span></p>
          </>
        )}
      </ActionDialog>
      <div className="decision-row">
        <ActionDialog label={<><HelpCircle size={16} aria-hidden="true" />Demander une précision</>} buttonClass="button-outline"
          title="Demander une précision" description="Consignez les informations à compléter. Le statut reste « En attente »."
          action={reviewListingAction} submitLabel={<><Check size={16} aria-hidden="true" />Enregistrer la demande</>}>
          {(state) => (
            <div className="form-grid">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="decision" value="clarify" />
              <ReasonField name="note" label="Informations demandées *" placeholder="Ex. : fournir des photos de la cuisine et de la salle de bain." state={state} />
            </div>
          )}
        </ActionDialog>
        <ActionDialog label={<><X size={16} aria-hidden="true" />Rejeter</>} buttonClass="button-outline button-danger-text"
          title="Rejeter la vérification" description="La maison restera non publiée jusqu’à une nouvelle vérification."
          action={reviewListingAction} submitLabel={<><X size={16} aria-hidden="true" />Confirmer le rejet</>} danger>
          {(state) => (
            <div className="form-grid">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="decision" value="reject" />
              <ReasonField name="note" label="Motif du rejet *" placeholder="Ex. : photos non conformes au logement visité." state={state} />
            </div>
          )}
        </ActionDialog>
      </div>
    </div>
  );
}

// Publier dans l'application (3 conditions) / Dépublier immédiatement (reason).
export function PublishControls({ id, published, eligible, buttonClass }: { id: string; published: boolean; eligible: boolean; buttonClass?: string }) {
  if (published) {
    return (
      <ActionDialog label={<><EyeOff size={16} aria-hidden="true" />Dépublier immédiatement</>} buttonClass={buttonClass ?? "button-outline button-danger-text full-width"}
        title="Dépublier la maison" description="Retirer immédiatement cette maison de la recherche et des nouvelles réservations."
        action={publishListingAction} submitLabel={<><EyeOff size={16} aria-hidden="true" />Dépublier maintenant</>} danger>
        {(state) => (
          <div className="form-grid">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="publish" value="0" />
            <ReasonField name="reason" label="Motif du retrait *" placeholder="Ex. : travaux en cours dans le logement." state={state}
              hint="10 caractères minimum. L’historique, les réservations et les contrats existants sont conservés." />
          </div>
        )}
      </ActionDialog>
    );
  }
  return (
    <ActionDialog label={<><Eye size={16} aria-hidden="true" />Publier dans l’application</>} buttonClass={buttonClass ?? "button-dark full-width"}
      disabled={!eligible} buttonTitle={eligible ? undefined : "Les trois conditions de publication doivent être réunies"}
      title="Publier cette maison" description="La maison sera visible dans l’application étudiante."
      action={publishListingAction} submitLabel={<><Eye size={16} aria-hidden="true" />Publier maintenant</>}>
      {() => (
        <>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="publish" value="1" />
          <p className="notice notice-info"><Check size={16} aria-hidden="true" /><span><strong>Toutes les conditions sont satisfaites.</strong> Maison approuvée · propriétaire approuvé · au moins une place disponible. Le serveur les revérifie au moment de publier.</span></p>
        </>
      )}
    </ActionDialog>
  );
}
