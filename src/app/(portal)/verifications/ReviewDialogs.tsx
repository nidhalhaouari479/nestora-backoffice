"use client";

import { Check, CheckCheck, PencilLine, X } from "lucide-react";
import { ActionDialog, FieldBox } from "@/components/admin/ActionDialog";
import { approveStudentSubmissionsAction, requestCorrectionAction, reviewNameChangeAction, reviewVerificationAction } from "./actions";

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

// Correction of a document already accepted (e.g. a wrong number spotted later).
export function CorrectionDialog({ id, summary, returnTo }: Props) {
  return (
    <ActionDialog label={<><PencilLine size={15} aria-hidden="true" />Demander une correction</>} buttonClass="button-outline button-small"
      title="Demander une correction" description={summary} action={requestCorrectionAction} submitLabel="Envoyer à l’étudiant">
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="return_to" value={returnTo} />
          <p className="notice notice-yellow form-field wide">Le document repasse « à corriger ». L’étudiant reçoit le message en notification et renvoie un document depuis son profil. Pour l’identité, il doit en renvoyer un avant sa prochaine demande de visite ou location.</p>
          <FieldBox label="Ce qui doit être corrigé *" htmlFor={`c-note-${id}`} error={state?.fieldErrors?.note} wide>
            <textarea id={`c-note-${id}`} name="note" rows={3} maxLength={500} placeholder="Ex. Le numéro saisi ne correspond pas au document." defaultValue={(state?.values?.note as string) ?? ""} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}

type NameProps = { id: string; summary: string; returnTo: string };

export function NameChangeDialogs({ id, summary, returnTo }: NameProps) {
  return (
    <span className="contract-actions">
      <ActionDialog label={<><X size={15} aria-hidden="true" />Refuser</>} buttonClass="button-outline button-small button-danger-text"
        title="Refuser la modification du nom" description={summary} action={reviewNameChangeAction} submitLabel="Refuser et prévenir l’étudiant" danger>
        {(state) => (
          <div className="form-grid">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="decision" value="rejected" />
            <input type="hidden" name="return_to" value={returnTo} />
            <FieldBox label="Motif du refus *" htmlFor={`n-note-${id}`} error={state?.fieldErrors?.note} wide>
              <textarea id={`n-note-${id}`} name="note" rows={3} maxLength={500} placeholder="Ex. Le nom demandé ne correspond pas à la pièce d’identité." defaultValue={(state?.values?.note as string) ?? ""} />
            </FieldBox>
          </div>
        )}
      </ActionDialog>
      <ActionDialog label={<><Check size={15} aria-hidden="true" />Appliquer</>} buttonClass="button-dark button-small"
        title="Appliquer le nouveau nom" description={summary} action={reviewNameChangeAction} submitLabel="Appliquer">
        {() => (
          <div className="form-grid">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="decision" value="approved" />
            <input type="hidden" name="return_to" value={returnTo} />
            <p className="notice notice-yellow form-field wide">Vérifie que le nouveau nom correspond à la pièce d’identité. Le changement est enregistré dans l’historique de l’étudiant, qui reçoit une notification.</p>
          </div>
        )}
      </ActionDialog>
    </span>
  );
}

// Every waiting document and name change of one student, accepted at once.
export function ApproveAllDialog({ userId, count, returnTo }: { userId: string; count: number; returnTo: string }) {
  return (
    <ActionDialog label={<><CheckCheck size={15} aria-hidden="true" />Valider les soumissions ({count})</>} buttonClass="button-dark button-small"
      title="Valider toutes les soumissions" description={`${count} élément${count > 1 ? "s" : ""} en attente`} action={approveStudentSubmissionsAction} submitLabel="Tout valider">
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="user_id" value={userId} />
          <input type="hidden" name="return_to" value={returnTo} />
          <p className="notice notice-yellow form-field wide">Accepte chaque document en attente (identité, faculté, photo) et applique la modification du nom demandée. Vérifie les documents avant de valider : l’étudiant reçoit une notification pour chaque décision.</p>
          <FieldBox label="Note (facultative)" htmlFor={`all-note-${userId}`} error={state?.fieldErrors?.note} wide>
            <textarea id={`all-note-${userId}`} name="note" rows={2} maxLength={500} defaultValue={(state?.values?.note as string) ?? ""} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}
