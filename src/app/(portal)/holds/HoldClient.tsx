"use client";

import { useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { ActionDialog, FieldBox } from "@/components/admin/ActionDialog";
import { cancelHoldAction } from "./actions";

const DAY_MS = 24 * 60 * 60 * 1000;

function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function parts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (value: number) => String(value).padStart(2, "0");
  return { hm: `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}`, s: pad(total % 60) };
}

// "06:23:54" in the list; refreshed every second on the client only (no hydration mismatch).
export function Countdown({ expiresAt, closedLabel }: { expiresAt: string; closedLabel?: string }) {
  const now = useNow();
  if (closedLabel) return <b className="mono">{closedLabel}</b>;
  if (now === null) return <b className="mono">--:--:--</b>;
  const left = new Date(expiresAt).getTime() - now;
  if (left <= 0) return <b className="mono">Délai écoulé</b>;
  const { hm, s } = parts(left);
  return <b className="mono">{hm}:{s}</b>;
}

// Big timer of the detail page with its progress ring and bar.
export function HoldTimer({ expiresAt }: { expiresAt: string }) {
  const now = useNow();
  const left = now === null ? DAY_MS : Math.max(0, new Date(expiresAt).getTime() - now);
  const pct = Math.round((left / DAY_MS) * 100);
  const { hm, s } = parts(left);
  const circumference = 2 * Math.PI * 44;
  return (
    <div className="hold-timer">
      <div>
        <small>Temps restant avant expiration</small>
        <strong suppressHydrationWarning>{now === null ? "--:--" : hm}<span>{now === null ? "" : s}</span></strong>
        <div className="hold-bar"><span style={{ width: `${pct}%` }} /></div>
      </div>
      <svg className="hold-ring" viewBox="0 0 100 100" aria-label={`${pct} % du délai restant`} role="img">
        <circle cx="50" cy="50" r="44" className="ring-bg" />
        <circle cx="50" cy="50" r="44" className="ring-fg" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - pct / 100)} />
        <text x="50" y="56" textAnchor="middle">{pct} %</text>
      </svg>
    </div>
  );
}

export function CancelHoldDialog({ id, code, returnTo }: { id: string; code: string; returnTo: string }) {
  return (
    <ActionDialog label={<><Lock size={15} aria-hidden="true" />Annuler administrativement</>} buttonClass="button-outline button-danger-text full-width"
      title="Annuler l’option" description={`${code} · Administration · Backoffice`} action={cancelHoldAction} cancelLabel="Retour"
      submitLabel="Confirmer l’annulation" danger>
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="return_to" value={returnTo} />
          <p className="notice notice-yellow form-field wide">L’option devient non convertible. L’étudiant est prévenu et n’a aucune pénalité. Le dossier reste consultable dans l’historique.</p>
          <FieldBox label="Motif *" htmlFor="h-reason" error={state?.fieldErrors?.reason} wide>
            <textarea id="h-reason" name="reason" rows={3} maxLength={500} placeholder="Indiquer le motif de l’annulation…" defaultValue={(state?.values?.reason as string) ?? ""} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}
