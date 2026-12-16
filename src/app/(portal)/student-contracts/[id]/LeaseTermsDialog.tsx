"use client";

import { Check, PenLine } from "lucide-react";
import { ActionDialog, FieldBox } from "@/components/admin/ActionDialog";
import type { ActionState } from "@/lib/forms";
import { updateLeaseContractAction } from "../actions";

export type EditableLease = {
  id: string; status: string; student_name: string; student_phone: string; owner_rent_tnd: number; deposit_tnd: number;
  start_date: string; end_date: string; signed_on: string | null; notes: string;
};

const value = (state: ActionState, key: string, fallback: string | number | null) => (state?.values?.[key] as string | undefined) ?? String(fallback ?? "");

// « Modifier le contrat »: Brouillon and En vigueur contracts.
export function LeaseTermsDialog({ lease }: { lease: EditableLease }) {
  const active = lease.status === "active";
  return (
    <ActionDialog label={<><PenLine size={16} aria-hidden="true" />Modifier le contrat</>} title="Modifier le contrat étudiant"
      description={active ? "Contrat en vigueur : les relevés mensuels déjà générés gardent leurs montants." : "Contrat en brouillon."}
      action={updateLeaseContractAction} wide submitLabel={<><Check size={16} aria-hidden="true" />Enregistrer</>}
      footerNote="Le loyer étudiant est recalculé avec le pourcentage AlmaDwell (Réglages). Chaque modification est notée dans l’historique.">
      {(state) => {
        const error = (key: string) => state?.fieldErrors?.[key];
        return (
          <div className="form-grid">
            <input type="hidden" name="id" value={lease.id} />
            <FieldBox label="Nom de l’étudiant *" htmlFor="t-name" error={error("student_name")}>
              <input id="t-name" name="student_name" maxLength={120} defaultValue={value(state, "student_name", lease.student_name)} />
            </FieldBox>
            <FieldBox label="Téléphone de l’étudiant *" htmlFor="t-phone" error={error("student_phone")}>
              <input id="t-phone" name="student_phone" type="tel" maxLength={30} defaultValue={value(state, "student_phone", lease.student_phone)} />
            </FieldBox>
            <FieldBox label="Loyer saisi · part du client (TND) *" htmlFor="t-rent" error={error("owner_rent_tnd")}>
              <input id="t-rent" name="owner_rent_tnd" type="number" min={1} step={1} defaultValue={value(state, "owner_rent_tnd", lease.owner_rent_tnd)} />
            </FieldBox>
            <FieldBox label="Caution (TND)" htmlFor="t-deposit" error={error("deposit_tnd")}>
              <input id="t-deposit" name="deposit_tnd" type="number" min={0} step={1} defaultValue={value(state, "deposit_tnd", lease.deposit_tnd)} />
            </FieldBox>
            <FieldBox label="Date d’entrée *" htmlFor="t-start" error={error("start_date")}>
              <input id="t-start" name="start_date" type="date" defaultValue={value(state, "start_date", lease.start_date)} />
            </FieldBox>
            <FieldBox label="Date de fin *" htmlFor="t-end" error={error("end_date")}>
              <input id="t-end" name="end_date" type="date" defaultValue={value(state, "end_date", lease.end_date)} />
            </FieldBox>
            <FieldBox label="Signé le" htmlFor="t-signed" error={error("signed_on")}>
              <input id="t-signed" name="signed_on" type="date" defaultValue={value(state, "signed_on", lease.signed_on)} />
            </FieldBox>
            <FieldBox label="Notes" htmlFor="t-notes" wide>
              <textarea id="t-notes" name="notes" rows={3} maxLength={2000} defaultValue={value(state, "notes", lease.notes)} />
            </FieldBox>
          </div>
        );
      }}
    </ActionDialog>
  );
}
