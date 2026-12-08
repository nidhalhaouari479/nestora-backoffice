"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock } from "lucide-react";
import { notify } from "@/components/FeedbackHost";
import { QuickModal } from "@/components/admin/QuickModal";

type Result = { ok: true; message: string } | { ok: false; error: string };
type Props = { visitId: string; reference: string; studentName: string; minDate: string; maxDate: string; action: (formData: FormData) => Promise<Result> };

// One-hour slots from 8:00 to 19:00 (same grid as the calendars).
const HOURS = Array.from({ length: 11 }, (_, index) => 8 + index);

// « Proposer deux autres créneaux »: the student chooses one of them in the app, then the visit is confirmed.
export function ProposeAlternativesButton({ visitId, reference, studentName, minDate, maxDate, action }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [slots, setSlots] = useState([{ date: minDate, hour: "10" }, { date: minDate, hour: "15" }]);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function update(index: number, key: "date" | "hour", value: string) {
    setSlots((list) => list.map((slot, at) => (at === index ? { ...slot, [key]: value } : slot)));
    setError(undefined);
  }

  function close() {
    if (pending) return;
    setOpen(false);
    setError(undefined);
  }

  function submit() {
    if (slots[0].date === slots[1].date && slots[0].hour === slots[1].hour) { setError("Les deux créneaux doivent être différents."); return; }
    const formData = new FormData();
    formData.set("id", visitId);
    slots.forEach((slot, index) => { formData.set(`date${index + 1}`, slot.date); formData.set(`hour${index + 1}`, slot.hour); });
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
      router.refresh();
    });
  }

  return (
    <>
      <button type="button" className="visit-update" onClick={() => setOpen(true)}>
        <CalendarClock size={14} aria-hidden="true" />Proposer 2 créneaux
      </button>
      {open && (
        <QuickModal title="Proposer deux autres créneaux" description={`${reference} · ${studentName} · l’étudiant choisit l’un des deux dans l’application.`}
          busy={pending} error={error} submitLabel="Envoyer à l’étudiant" onSubmit={submit} onClose={close}>
          <div className="form-grid">
            {slots.map((slot, index) => (
              <fieldset key={index} className="alt-slot-field">
                <legend>Créneau {index + 1}</legend>
                <div className="form-field">
                  <label htmlFor={`alt-date-${visitId}-${index}`}>Date</label>
                  <input id={`alt-date-${visitId}-${index}`} type="date" min={minDate} max={maxDate} value={slot.date} onChange={(event) => update(index, "date", event.target.value)} required />
                </div>
                <div className="form-field">
                  <label htmlFor={`alt-hour-${visitId}-${index}`}>Heure</label>
                  <select id={`alt-hour-${visitId}-${index}`} value={slot.hour} onChange={(event) => update(index, "hour", event.target.value)}>
                    {HOURS.map((hour) => <option key={hour} value={hour}>{`${String(hour).padStart(2, "0")}:00 – ${String(hour + 1).padStart(2, "0")}:00`}</option>)}
                  </select>
                </div>
              </fieldset>
            ))}
            <p className="field-hint wide">Chaque créneau doit être libre dans le calendrier AlmaDwell et dans celui du client. La demande reste « À traiter » jusqu’au choix de l’étudiant.</p>
          </div>
        </QuickModal>
      )}
    </>
  );
}
