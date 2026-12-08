"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MessageSquarePlus } from "lucide-react";
import { confirmDialog, notify } from "@/components/FeedbackHost";
import { QuickModal } from "@/components/admin/QuickModal";
import { CLIENT_HOUSE_STATES, isClientHouseState } from "@/lib/client-house-shared";
import { clientRequestChangeAction, clientSetHouseStatusAction } from "@/app/client/actions";

// État de la maison : Disponible / Non disponible / Louée. Read-only for drafts and archived houses.
export function HouseStateControl({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [target, setTarget] = useState<string | null>(null);
  const editable = isClientHouseState(status);

  function choose(next: string) {
    if (next === status || pending) return;
    const state = CLIENT_HOUSE_STATES.find((item) => item.value === next)!;
    startTransition(async () => {
      const ok = await confirmDialog({
        title: `Passer la maison en « ${state.label} » ?`,
        message: next === "published"
          ? "Elle sera de nouveau proposée aux étudiants, qui pourront demander des visites."
          : "Elle ne sera plus proposée aux étudiants. L’équipe AlmaDwell est prévenue.",
        confirmLabel: state.label,
        tone: next === "published" ? "default" : "danger",
      });
      if (!ok) return;
      setTarget(next);
      const result = await clientSetHouseStatusAction(id, next);
      setTarget(null);
      if (result.ok) {
        notify.success(result.message);
        router.refresh();
      } else {
        notify.error(result.error);
      }
    });
  }

  return (
    <div className="house-state">
      <div className="house-state-options" role="radiogroup" aria-label="État de la maison">
        {CLIENT_HOUSE_STATES.map((state) => {
          const active = state.value === status;
          return (
            <button key={state.value} type="button" role="radio" aria-checked={active}
              className={`house-state-option state-${state.value}${active ? " is-active" : ""}`}
              disabled={!editable || pending} onClick={() => choose(state.value)}>
              <span className="house-state-dot" aria-hidden="true" />
              <span><strong>{state.label}</strong><small>{state.hint}</small></span>
              {target === state.value && <Loader2 className="spin" size={14} aria-label="Enregistrement…" />}
            </button>
          );
        })}
      </div>
      {!editable && <p className="field-hint">Cette maison n’est pas encore en ligne : son état est géré par ton conseiller AlmaDwell.</p>}
    </div>
  );
}

// "Demander une modification": popup with a free message sent to the AlmaDwell team.
export function ChangeRequestButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function close() {
    setOpen(false);
    setError(undefined);
  }

  function send() {
    if (message.trim().length < 3) { setError("Écris ta demande (3 caractères minimum)."); return; }
    startTransition(async () => {
      const result = await clientRequestChangeAction(id, message);
      if (result.ok) {
        notify.success(result.message);
        setMessage("");
        close();
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <>
      <button type="button" className="button-dark" onClick={() => setOpen(true)}>
        <MessageSquarePlus size={16} aria-hidden="true" />Demander une modification
      </button>
      {open && (
        <QuickModal title="Demander une modification" description={title} busy={pending} error={error} submitLabel="Envoyer la demande" onSubmit={send} onClose={close}>
          <div className="form-field">
            <label htmlFor="change-message">Que faut-il modifier ?</label>
            <textarea id="change-message" rows={6} maxLength={2000} autoFocus value={message} onChange={(event) => setMessage(event.target.value)}
              placeholder="Ex. : le prix passe à 650 DT à partir de janvier ; ajouter la machine à laver ; nouvelles photos de la chambre…" />
            <p className="field-hint">Ton message est envoyé à l’équipe AlmaDwell, qui met l’annonce à jour. {message.trim().length}/2000</p>
          </div>
        </QuickModal>
      )}
    </>
  );
}
