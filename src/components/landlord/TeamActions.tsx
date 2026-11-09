import { CONTRACT_STATUS, CONTRACT_STATUS_VALUES, nextStatementStep, type Statement } from "@/lib/landlord-shared";
import { advanceStatementAction, updateLandlordContractStatusAction, updateLeaseStatusAction, uploadContractDocumentAction } from "@/app/(portal)/landlords/records-actions";
import { Select } from "@/components/admin/Select";

const CONTRACT_ERRORS: Record<string, string> = {
  document: "Joins d’abord le contrat signé (bouton « Joindre ») avant de le mettre « En vigueur ».",
  file: "Choisis un fichier PDF, JPG, PNG ou WebP de moins de 10 Mo.",
  upload: "Le document n’a pas pu être envoyé. Vérifie que la migration 202611090010 est appliquée et réessaie.",
};

// Error after a contract action (?error=document|file|upload).
export function ContractErrorNotice({ error }: { error?: string | string[] }) {
  const message = typeof error === "string" ? CONTRACT_ERRORS[error] : undefined;
  return message ? <p className="notice notice-error flash" role="alert">{message}</p> : null;
}

// Row actions of the team pages; returnTo brings the user back to the page they came from.

// Status + signed document of a contract (team pages).
export function ContractActions(props: { kind: "client" | "lease"; landlordId: string; id: string; status: string; returnTo: string; hasDocument: boolean }) {
  return (
    <span className="contract-actions">
      <ContractStatusForm {...props} />
      <DocumentUploadForm {...props} />
    </span>
  );
}

export function DocumentUploadForm({ kind, landlordId, id, returnTo, hasDocument }: { kind: "client" | "lease"; landlordId: string; id: string; returnTo: string; hasDocument: boolean }) {
  return (
    <form action={uploadContractDocumentAction} className="inline-status-form doc-upload-form">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="landlord_id" value={landlordId} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="return_to" value={returnTo} />
      <input name="document" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required aria-label="Contrat signé (PDF ou photo)" />
      <button type="submit" className="button-outline">{hasDocument ? "Remplacer" : "Joindre"}</button>
    </form>
  );
}

export function ContractStatusForm({ kind, landlordId, id, status, returnTo }: { kind: "client" | "lease"; landlordId: string; id: string; status: string; returnTo: string }) {
  return (
    <form action={kind === "client" ? updateLandlordContractStatusAction : updateLeaseStatusAction} className="inline-status-form">
      <input type="hidden" name="landlord_id" value={landlordId} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="return_to" value={returnTo} />
      <Select name="status" defaultValue={status} aria-label="Changer le statut">
        {CONTRACT_STATUS_VALUES.map((value) => <option key={value} value={value}>{CONTRACT_STATUS[value].label}</option>)}
      </Select>
      <button type="submit" className="button-outline">OK</button>
    </form>
  );
}

export function StatementStepForm({ row, returnTo }: { row: Statement; returnTo: string }) {
  const step = nextStatementStep(row.management_mode, row.status);
  if (!step) return <span className="muted">Terminé</span>;
  return (
    <form action={advanceStatementAction} className="inline-status-form">
      <input type="hidden" name="landlord_id" value={row.landlord_id} />
      <input type="hidden" name="id" value={row.id} />
      <input type="hidden" name="return_to" value={returnTo} />
      <input name="payment_reference" placeholder="Réf. virement" aria-label="Référence du virement (optionnel)" />
      <button type="submit" className="button-outline">{step.label}</button>
    </form>
  );
}
