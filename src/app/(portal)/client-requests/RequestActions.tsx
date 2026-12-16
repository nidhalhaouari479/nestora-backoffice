"use client";

import { useCallback, useState, useTransition } from "react";
import { Check, PenLine, RotateCcw, X } from "lucide-react";
import { notify } from "@/components/FeedbackHost";
import { ActionDialog, FieldBox } from "@/components/admin/ActionDialog";
import { RowMenu, type RowMenuItem } from "@/components/admin/RowMenu";
import { REPLY_LIMITS, type ClientRequestStatus } from "@/lib/client-requests-shared";
import type { ActionState } from "@/lib/forms";
import { answerClientRequestAction, reopenClientRequestAction } from "./actions";

const value = (state: ActionState, key: string) => (state?.values?.[key] as string | undefined) ?? "";

function ReplyField({ state, required }: { state: ActionState; required: boolean }) {
  return (
    <FieldBox label={required ? "Motif du refus *" : "Réponse au client"} htmlFor="reply-text" wide error={state?.fieldErrors?.reply}
      hint={required ? `${REPLY_LIMITS.rejectMin} caractères minimum. Le client lit ce motif dans son espace.` : "Facultatif. Le client lit cette réponse dans son espace (« Mes demandes »)."}>
      <textarea id="reply-text" name="reply" rows={4} maxLength={REPLY_LIMITS.max} defaultValue={value(state, "reply")}
        placeholder={required ? "Ex. : la photo demandée ne correspond pas au logement visité." : "Ex. : c’est fait, la description de la maison est à jour."} />
    </FieldBox>
  );
}

// « Marquer traitée » + chevron menu: Modifier la maison, Marquer traitée, Rejeter avec raison, Rouvrir.
export function RequestActions({ id, listingId, status, summary }: { id: string; listingId: string; status: ClientRequestStatus; summary: string }) {
  const [dialog, setDialog] = useState<"done" | "rejected" | null>(null);
  const [pending, startTransition] = useTransition();
  const open = status === "open";
  const onOpenChange = useCallback((next: boolean) => { if (!next) setDialog(null); }, []); // stable: opening goes through setDialog

  const reopen = () => startTransition(async () => {
    const result = await reopenClientRequestAction(id);
    if (result.error) notify.error(result.error);
  });

  const items: RowMenuItem[] = [
    { href: `/properties/${listingId}`, label: "Modifier la maison", icon: <PenLine size={15} aria-hidden="true" /> },
    ...(open
      ? [
          { onSelect: () => setDialog("done"), label: "Marquer traitée", icon: <Check size={15} aria-hidden="true" /> },
          { onSelect: () => setDialog("rejected"), label: "Rejeter avec raison", icon: <X size={15} aria-hidden="true" />, danger: true },
        ] satisfies RowMenuItem[]
      : [{ onSelect: reopen, label: "Rouvrir la demande", icon: <RotateCcw size={15} aria-hidden="true" /> }] satisfies RowMenuItem[]),
  ];

  return (
    <>
      <RowMenu items={items} primary={open ? (
        <button type="button" className="button-outline button-small" onClick={() => setDialog("done")}><Check size={14} aria-hidden="true" />Marquer traitée</button>
      ) : pending ? <span className="muted">Réouverture…</span> : undefined} />

      <ActionDialog open={dialog === "done"} onOpenChange={onOpenChange}
        title="Marquer la demande traitée" description={summary} action={answerClientRequestAction}
        submitLabel={<><Check size={16} aria-hidden="true" />Marquer traitée</>}>
        {(state) => (
          <div className="form-grid">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="decision" value="done" />
            <ReplyField state={state} required={false} />
          </div>
        )}
      </ActionDialog>

      <ActionDialog open={dialog === "rejected"} onOpenChange={onOpenChange}
        title="Rejeter la demande" description={summary} action={answerClientRequestAction} danger
        submitLabel={<><X size={16} aria-hidden="true" />Confirmer le refus</>}>
        {(state) => (
          <div className="form-grid">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="decision" value="rejected" />
            <ReplyField state={state} required />
          </div>
        )}
      </ActionDialog>
    </>
  );
}
