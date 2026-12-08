"use client";

import { type ReactNode, useState } from "react";
import type { ActionState } from "@/lib/forms";
import { ActionDialog, FieldBox } from "@/components/admin/ActionDialog";
import { LANDLORD_MODES, type LandlordMode } from "@/lib/landlord-shared";
import { endClientContractAction, replaceClientContractDocumentAction, saveClientContractAction } from "@/app/(portal)/client-contracts/actions";
import { Select } from "@/components/admin/Select";

export { ActionDialog };

export type ContractClientOption = { id: string; name: string; reference: string; mode: LandlordMode; activeReference: string | null };
export type EditableContract = { id: string; landlord_id: string; reference: string; start_date: string; end_date: string | null; signed_on: string | null; notes: string; hasDocument: boolean };

// Nouveau contrat client · Modifier un brouillon · Mettre en vigueur.
export function ClientContractDialog({ variant, clients, contract, defaultClientId, markupPct, clientPct, today, label, buttonClass }: {
  variant: "create" | "edit" | "activate"; clients: ContractClientOption[]; contract?: EditableContract; defaultClientId?: string;
  markupPct: number; clientPct: number; today: string; label: ReactNode; buttonClass?: string;
}) {
  const titles = { create: "Nouveau contrat client", edit: "Modifier le brouillon", activate: "Mettre le contrat en vigueur" };
  const submit = { create: "Créer le contrat", edit: "Enregistrer les modifications", activate: "Mettre en vigueur" };
  return (
    <ActionDialog label={label} buttonClass={buttonClass} title={titles[variant]} description="Accord commercial entre AlmaDwell et un propriétaire" action={saveClientContractAction} submitLabel={submit[variant]} wide>
      {(state) => <ClientContractFields state={state} variant={variant} clients={clients} contract={contract} defaultClientId={defaultClientId} markupPct={markupPct} clientPct={clientPct} today={today} />}
    </ActionDialog>
  );
}

function ClientContractFields({ state, variant, clients, contract, defaultClientId, markupPct, clientPct, today }: {
  state: ActionState; variant: "create" | "edit" | "activate"; clients: ContractClientOption[]; contract?: EditableContract; defaultClientId?: string; markupPct: number; clientPct: number; today: string;
}) {
  const errors = state?.fieldErrors ?? {};
  const [clientId, setClientId] = useState(contract?.landlord_id ?? defaultClientId ?? "");
  const [status, setStatus] = useState(variant === "activate" ? "active" : "draft");
  const client = clients.find((item) => item.id === clientId);
  const replaces = status === "active" && client?.activeReference && client.activeReference !== contract?.reference ? client.activeReference : null;

  return (
    <div className="form-grid">
      {contract && <input type="hidden" name="id" value={contract.id} />}
      {variant === "activate" && <input type="hidden" name="status" value="active" />}
      <FieldBox label="Client *" htmlFor="landlord_id" error={errors.landlord_id} hint="Le type de gestion est défini dans la fiche client." wide>
        <Select id="landlord_id" name="landlord_id" value={clientId} onChange={(event) => setClientId(event.target.value)} disabled={Boolean(contract)} required
          searchable searchPlaceholder="Rechercher un client : nom, référence">
          <option value="" disabled>Choisir le client…</option>
          {clients.map((item) => <option key={item.id} value={item.id}>{item.name} — {item.reference}</option>)}
        </Select>
      </FieldBox>
      <div className="form-field">
        <label>Mode de gestion</label>
        <p className="field-badge">{client ? LANDLORD_MODES[client.mode].label : "—"}</p>
      </div>
      <div className="form-field">
        <label>Part AlmaDwell</label>
        <p className="field-badge">+{markupPct} % étudiant · −{clientPct} % client</p>
        <p className="field-hint">Taux des Réglages, figés à la création · non modifiables ici.</p>
      </div>
      <FieldBox label="Date de début *" htmlFor="start_date" error={errors.start_date}>
        <input id="start_date" name="start_date" type="date" defaultValue={contract?.start_date ?? today} required />
      </FieldBox>
      <FieldBox label="Date de fin (optionnelle)" htmlFor="end_date" error={errors.end_date}>
        <input id="end_date" name="end_date" type="date" defaultValue={contract?.end_date ?? ""} />
      </FieldBox>
      {variant !== "activate" && (
        <FieldBox label="Statut *" htmlFor="status">
          <Select id="status" name="status" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="draft">Brouillon</option>
            <option value="active">En vigueur</option>
          </Select>
        </FieldBox>
      )}
      <FieldBox label={status === "active" ? "Signé le *" : "Signé le"} htmlFor="signed_on" error={errors.signed_on}>
        <input id="signed_on" name="signed_on" type="date" defaultValue={contract?.signed_on ?? ""} />
      </FieldBox>
      <FieldBox label="Contrat signé (PDF ou photo)" htmlFor="document" error={errors.document} wide
        hint={contract?.hasDocument ? "Un document est déjà joint : en choisir un autre le remplace." : "Obligatoire pour « En vigueur ». PDF, JPG ou PNG · 10 Mo max."}>
        <input id="document" name="document" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" />
      </FieldBox>
      <FieldBox label="Notes (facultatives)" htmlFor="notes" wide>
        <textarea id="notes" name="notes" rows={3} defaultValue={contract?.notes ?? ""} placeholder="Conditions particulières…" />
      </FieldBox>
      {replaces && (
        <div className={`form-field wide ${errors.confirm_replace ? "has-error" : ""}`}>
          <p className="notice notice-yellow">
            {client?.name} possède déjà le contrat {replaces} en vigueur. La mise en vigueur de ce contrat terminera automatiquement l’ancien, en conservant son document et son historique. Aucun paiement ni reversement n’est effectué.
          </p>
          <label className="check-chip"><input type="checkbox" name="confirm_replace" value="1" /><span>Je confirme le remplacement de {replaces}</span></label>
          {errors.confirm_replace && <p className="field-error" role="alert">{errors.confirm_replace}</p>}
        </div>
      )}
    </div>
  );
}

export function EndClientContractDialog({ id }: { id: string }) {
  return (
    <ActionDialog label="Terminer le contrat" buttonClass="button-outline button-danger-text" title="Terminer ce contrat ?" description="Le document et l’historique sont conservés."
      action={endClientContractAction} submitLabel="Terminer le contrat" danger>
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="id" value={id} />
          <p className="notice notice-yellow form-field wide">La fin du contrat commercial peut nécessiter une vérification des engagements en cours. Les réservations et paiements existants ne sont pas annulés.</p>
          <FieldBox label="Motif de fin *" htmlFor="reason" error={state?.fieldErrors?.reason} wide>
            <textarea id="reason" name="reason" rows={3} required placeholder="Indiquer le motif de fin du contrat…" defaultValue={state?.values?.reason as string | undefined} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}

export function ClientContractDocumentDialog({ id, hasDocument }: { id: string; hasDocument: boolean }) {
  return (
    <ActionDialog label={hasDocument ? "Remplacer le document" : "Ajouter le document"} title={hasDocument ? "Remplacer le document" : "Joindre le document signé"}
      action={replaceClientContractDocumentAction} submitLabel="Enregistrer">
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="id" value={id} />
          <FieldBox label="Contrat signé (PDF ou photo)" htmlFor="document" error={state?.fieldErrors?.document} hint="PDF, JPG ou PNG · 10 Mo max. Le remplacement reste tracé dans l’historique." wide>
            <input id="document" name="document" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}
