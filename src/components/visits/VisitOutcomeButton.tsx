"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, CircleSlash, Hourglass, KeyRound, RefreshCw } from "lucide-react";
import { notify } from "@/components/FeedbackHost";
import { QuickModal } from "@/components/admin/QuickModal";

type Outcome = "declined" | "thinking" | "booked";
type Result = { ok: true; message: string } | { ok: false; error: string; field?: "amount" | "file" | "note" };

const CHOICES: { value: Outcome; title: string; text: string; icon: typeof CircleSlash }[] = [
  { value: "declined", title: "Il élimine la maison", text: "L’étudiant ne veut pas la louer.", icon: CircleSlash },
  { value: "thinking", title: "Il réfléchit", text: "En attente de sa décision ; tu pourras mettre à jour plus tard.", icon: Hourglass },
  { value: "booked", title: "Il confirme la location", text: "Montant de réservation et reçu obligatoires.", icon: KeyRound },
];

// "Visite effectuée" (confirmed visit) or "Mettre à jour le résultat" (student still thinking).
export function VisitOutcomeButton({ visitId, reference, studentName, listingTitle, update = false, action }: {
  visitId: string; reference: string; studentName: string; listingTitle: string; update?: boolean;
  action: (formData: FormData) => Promise<Result>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<{ message: string; field?: "amount" | "file" | "note" }>();
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  function close() {
    if (pending) return;
    setOpen(false);
    setError(undefined);
  }

  function submit() {
    if (!outcome) { setError({ message: "Choisis le résultat de la visite." }); return; }
    if (outcome === "booked" && !(Number(amount) > 0)) { setError({ message: "Indique le montant de la réservation.", field: "amount" }); return; }
    if (outcome === "booked" && !fileRef.current?.files?.[0]) { setError({ message: "Joins le reçu de la réservation.", field: "file" }); return; }
    const formData = new FormData();
    formData.set("id", visitId);
    formData.set("outcome", outcome);
    formData.set("note", note);
    if (outcome === "booked") {
      formData.set("amount", amount);
      const file = fileRef.current?.files?.[0];
      if (file) formData.set("receipt", file);
    }
    startTransition(async () => {
      let result: Result;
      try {
        result = await action(formData);
      } catch {
        result = { ok: false, error: "Le serveur n’a pas pu enregistrer. Recharge la page et réessaie." };
      }
      if (result.ok) {
        notify.success(result.message);
        setOpen(false);
        setOutcome(null); setAmount(""); setNote(""); setError(undefined);
        router.refresh();
      } else {
        setError({ message: result.error, field: result.field });
      }
    });
  }

  return (
    <>
      <button type="button" className={update ? "visit-update" : "visit-done"} onClick={() => setOpen(true)}>
        {update ? <RefreshCw size={14} aria-hidden="true" /> : <CheckCheck size={14} aria-hidden="true" />}
        {update ? "Mettre à jour le résultat" : "Visite effectuée"}
      </button>
      {open && (
        <QuickModal title={update ? "Résultat de la visite" : "Visite effectuée"} description={`${reference} · ${studentName} · ${listingTitle}`}
          busy={pending} error={error?.message} submitLabel="Enregistrer" onSubmit={submit} onClose={close}>
          <fieldset className="outcome-choices">
            <legend>Qu’a décidé l’étudiant ?</legend>
            {CHOICES.map((choice) => {
              const Icon = choice.icon;
              return (
                <label key={choice.value} className={`outcome-choice outcome-${choice.value}${outcome === choice.value ? " is-selected" : ""}`}>
                  <input type="radio" name="outcome" value={choice.value} checked={outcome === choice.value}
                    onChange={() => { setOutcome(choice.value); setError(undefined); }} />
                  <span className="outcome-icon" aria-hidden="true"><Icon size={18} /></span>
                  <span><strong>{choice.title}</strong><small>{choice.text}</small></span>
                </label>
              );
            })}
          </fieldset>

          {outcome === "booked" && (
            <div className="form-grid outcome-booking">
              <div className={`form-field ${error?.field === "amount" ? "has-error" : ""}`}>
                <label htmlFor="outcome-amount">Montant de la réservation (TND) *</label>
                <input id="outcome-amount" type="number" inputMode="numeric" min={1} step={1} value={amount} placeholder="500"
                  onChange={(event) => setAmount(event.target.value)} required />
              </div>
              <div className={`form-field ${error?.field === "file" ? "has-error" : ""}`}>
                <label htmlFor="outcome-receipt">Reçu de la réservation *</label>
                <input id="outcome-receipt" ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required
                  onChange={() => { if (error?.field === "file") setError(undefined); }} />
                <p className="field-hint">PDF, JPG, PNG ou WebP · 10 Mo max.</p>
              </div>
              <p className="field-hint wide">Un dossier de location et un paiement de réservation sont créés. Le paiement est ensuite vérifié dans « Paiements de réservation ».</p>
            </div>
          )}

          {outcome && (
            <div className={`form-field outcome-note ${error?.field === "note" ? "has-error" : ""}`}>
              <label htmlFor="outcome-note">Note (facultative)</label>
              <textarea id="outcome-note" rows={3} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)}
                placeholder={outcome === "declined" ? "Ex. : trop loin de la faculté, chambre trop petite…" : outcome === "thinking" ? "Ex. : rappeler vendredi, hésite avec une autre maison…" : "Ex. : paiement en espèces à l’agence, emménagement le 1er janvier…"} />
            </div>
          )}
        </QuickModal>
      )}
    </>
  );
}
