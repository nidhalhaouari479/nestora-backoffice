"use client";

import { useTransition } from "react";
import { Loader2, X } from "lucide-react";
import { confirmDialog } from "@/components/FeedbackHost";

type Props = { visitId: string; filter: string; reference: string; confirmed: boolean; action: (formData: FormData) => Promise<void> };

// Cancels a visit after a confirmation (the student is notified and the visit does not count).
export function CancelVisitButton({ visitId, filter, reference, confirmed, action }: Props) {
  const [pending, startTransition] = useTransition();

  async function cancel() {
    const ok = await confirmDialog({
      title: "Annuler cette visite ?",
      message: `${reference} · ${confirmed ? "Le rendez-vous est retiré des calendriers." : "La demande est refusée."} L’étudiant est prévenu et la visite ne compte pas dans ses visites gratuites.`,
      confirmLabel: "Annuler la visite",
      cancelLabel: "Garder",
      tone: "danger",
    });
    if (!ok) return;
    const formData = new FormData();
    formData.set("id", visitId);
    formData.set("filter", filter);
    startTransition(() => action(formData));
  }

  return (
    <button type="button" className="visit-cancel" onClick={cancel} disabled={pending}>
      {pending ? <Loader2 className="spin" size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
      Annuler
    </button>
  );
}
