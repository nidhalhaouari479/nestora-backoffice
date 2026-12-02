"use client";

import { Check, X } from "lucide-react";
import { ActionDialog, FieldBox } from "@/components/admin/ActionDialog";
import { reviewVerificationAction } from "./actions";

type Props = { id: string; summary: string; returnTo: string };

const REASONS = [
  "Document illisible ou flou : renvoie une photo nette, bien éclairée.",
  "Le numéro saisi ne correspond pas au document.",
  "Document incomplet : il manque le recto ou le verso.",
  "Document expiré ou d’une année précédente.",
];

export function ApproveDialog({ id, summary, returnTo }: Props) {
  return (
    <ActionDialog label={<><Check size={15} aria-hidden="true" />Accepter</>} buttonClass="button-dark button-small"
      title="Accepter le document" description={summary} action={reviewVerificationAction} submitLabel="Accepter">
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="decision" value="approved" />
          <input type="hidden" name="return_to" value={returnTo} />
          <p className="notice notice-yellow form-field wide">Vérifie que le nom, le numéro et la photo correspondent bien à l’étudiant. L’étudiant reçoit une notification.</p>
          <FieldBox label="Note (facultative)" htmlFor={`a-note-${id}`} error={state?.fieldErrors?.note} wide>
            <textarea id={`a-note-${id}`} name="note" rows={2} maxLength={500} placeholder="Ajoutée à la notification de l’étudiant…" defaultValue={(state?.values?.note as string) ?? ""} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}

export function RejectDialog({ id, summary, returnTo }: Props) {
  return (
    <ActionDialog label={<><X size={15} aria-hidden="true" />Refuser</>} buttonClass="button-outline button-small button-danger-text"
      title="Refuser le document" description={summary} action={reviewVerificationAction} submitLabel="Refuser et prévenir l’étudiant" danger>
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="decision" value="rejected" />
          <input type="hidden" name="return_to" value={returnTo} />
          <p className="notice notice-yellow form-field wide">Le motif est envoyé à l’étudiant dans une notification. Il pourra renvoyer un nouveau document depuis son profil.</p>
          <FieldBox label="Motif du refus *" htmlFor={`r-note-${id}`} error={state?.fieldErrors?.note} wide>
            <textarea id={`r-note-${id}`} name="note" rows={3} maxLength={500}
              placeholder="Ex. Document illisible : renvoie une photo nette." defaultValue={(state?.values?.note as string) ?? ""} />
          </FieldBox>
          <div className="form-field wide verif-reasons">
            <small>Motifs fréquents :</small>
            {REASONS.map((reason) => (
              <button key={reason} type="button" className="chip-button" onClick={(event) => {
                const area = event.currentTarget.closest("form")?.querySelector<HTMLTextAreaElement>("textarea[name=note]");
                if (area) { area.value = reason; area.focus(); }
              }}>{reason}</button>
            ))}
          </div>
        </div>
      )}
    </ActionDialog>
  );
}
