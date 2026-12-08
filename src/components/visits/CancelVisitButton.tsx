"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { notify } from "@/components/FeedbackHost";
import { QuickModal } from "@/components/admin/QuickModal";

type Result = { ok: true; message: string } | { ok: false; error: string };
type Props = { visitId: string; reference: string; confirmed: boolean; action: (formData: FormData) => Promise<Result> };

const REASONS = ["Indisponibilité du propriétaire", "Logement plus disponible", "Travaux ou incident dans le logement", "Demande de l’étudiant"];

// Cancels a visit with a reason shown to the student in « Mes visites » (the visit does not count).
export function CancelVisitButton({ visitId, reference, confirmed, action }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function close() {
    if (pending) return;
    setOpen(false);
    setError(undefined);
  }

  function submit() {
    if (reason.trim().length < 3) { setError("Indique le motif de l’annulation : il sera affiché à l’étudiant."); return; }
    const formData = new FormData();
    formData.set("id", visitId);
    formData.set("reason", reason.trim());
    startTransition(async () => {
      let result: Result;
      try {
        result = await action(formData);
      } catch {
        result = { ok: false, error: "Le serveur n’a pas pu enregistrer. Recharge la page et réessaie." };
      }
      if (!result.ok) { setError(result.error); return; }
      notify.success(result.message);
      setOpen(false);
      setReason("");
      router.refresh();
    });
  }

  return (
    <>
      <button type="button" className="visit-cancel" onClick={() => setOpen(true)}>
        <X size={14} aria-hidden="true" />Annuler
      </button>
      {open && (
        <QuickModal title="Annuler cette visite" busy={pending} error={error} submitLabel="Annuler la visite" onSubmit={submit} onClose={close}
          description={`${reference} · ${confirmed ? "Le rendez-vous est retiré des calendriers." : "La demande est refusée."} L’étudiant est prévenu et la visite ne compte pas dans ses visites gratuites.`}>
          <div className="form-field">
            <label htmlFor={`cancel-reason-${visitId}`}>Motif affiché à l’étudiant *</label>
            <textarea id={`cancel-reason-${visitId}`} rows={3} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)}
              placeholder="Ex. : indisponibilité du propriétaire ce jour-là" required />
            <div className="verif-reasons cancel-reasons" role="group" aria-label="Motifs fréquents">
              {REASONS.map((item) => (
                <button key={item} type="button" className="chip-button" onClick={() => setReason(item)}>{item}</button>
              ))}
            </div>
            <p className="field-hint">{reason.length}/300 caractères.</p>
          </div>
        </QuickModal>
      )}
    </>
  );
}
