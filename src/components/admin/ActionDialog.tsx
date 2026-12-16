"use client";

import { type ReactNode, startTransition, useActionState, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";
import type { ActionState } from "@/lib/forms";

export type DialogAction = (state: ActionState, formData: FormData) => Promise<ActionState>;

function useDialogKeys(open: boolean, setOpen: (open: boolean) => void, bodyRef: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (!open) return;
    bodyRef.current?.querySelector<HTMLElement>("input:not([type=hidden]):not([readonly]), select, textarea")?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, setOpen, bodyRef]);
}

// Button + popup holding a real <form>. The form is submitted by hand (no automatic reset), so the
// chosen file and the typed values stay in place when the server returns an error.
// Controlled mode (open + onOpenChange): no button of its own, opened from elsewhere (e.g. a RowMenu item).
export function ActionDialog({
  label, buttonClass = "button-outline", disabled = false, buttonTitle, title, description, action, submitLabel, cancelLabel = "Annuler",
  footerNote, danger = false, wide = false, submitDisabled = false, open: openProp, onOpenChange, children,
}: {
  label?: ReactNode; buttonClass?: string; disabled?: boolean; buttonTitle?: string; title: string; description?: string; action: DialogAction;
  submitLabel: ReactNode; cancelLabel?: string; footerNote?: ReactNode; danger?: boolean; wide?: boolean; submitDisabled?: boolean;
  open?: boolean; onOpenChange?: (open: boolean) => void; children: (state: ActionState) => ReactNode;
}) {
  const [innerOpen, setInnerOpen] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : innerOpen;
  const setOpen = useCallback((next: boolean) => (controlled ? onOpenChange?.(next) : setInnerOpen(next)), [controlled, onOpenChange]);
  const [state, dispatch, pending] = useActionState(action, undefined);
  const wasPending = useRef(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Success = the action redirected (no error came back): close the popup.
  useEffect(() => {
    if (wasPending.current && !pending && !state?.error) setOpen(false);
    wasPending.current = pending;
  }, [pending, state, setOpen]);

  useDialogKeys(open, setOpen, bodyRef);

  useEffect(() => {
    if (state?.error) bodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [state]);

  return (
    <>
      {!controlled && <button type="button" className={buttonClass} onClick={() => setOpen(true)} disabled={disabled} title={buttonTitle}>{label}</button>}
      {open && createPortal(
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !pending) setOpen(false); }}>
          <form className={`modal ${wide ? "modal-md" : "modal-sm"}`} role="dialog" aria-modal="true" aria-labelledby="action-dialog-title" noValidate
            onSubmit={(event) => {
              event.preventDefault();
              const native = event.nativeEvent as SubmitEvent;
              const data = new FormData(event.currentTarget, native.submitter as HTMLButtonElement | null);
              startTransition(() => dispatch(data));
            }}>
            <div className="modal-head">
              <div>
                <h3 id="action-dialog-title">{title}</h3>
                {description && <p>{description}</p>}
              </div>
              <button type="button" className="modal-close" onClick={() => setOpen(false)} aria-label="Fermer"><X size={18} aria-hidden="true" /></button>
            </div>
            <div ref={bodyRef} className="modal-body">
              {state?.error && <p className="notice notice-error form-banner" role="alert">{state.error}</p>}
              {children(state)}
            </div>
            <div className="modal-footer">
              {footerNote && <p className="modal-footer-note">{footerNote}</p>}
              <button type="button" className="button-outline" onClick={() => setOpen(false)} disabled={pending}>{cancelLabel}</button>
              <button type="submit" className={danger ? "button-danger-solid" : "button-dark"} disabled={pending || submitDisabled}>
                {pending && <Loader2 className="spin" size={16} aria-hidden="true" />}{submitLabel}
              </button>
            </div>
          </form>
        </div>,
        document.body,
      )}
    </>
  );
}

// Read-only popup (consultation): no form, a single close button.
export function InfoDialog({ label, buttonClass = "button-outline", title, description, footerNote, wide = false, children }: {
  label: ReactNode; buttonClass?: string; title: string; description?: string; footerNote?: ReactNode; wide?: boolean; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  useDialogKeys(open, setOpen, bodyRef);

  return (
    <>
      <button type="button" className={buttonClass} onClick={() => setOpen(true)}>{label}</button>
      {open && createPortal(
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
          <div className={`modal ${wide ? "modal-md" : "modal-sm"}`} role="dialog" aria-modal="true" aria-labelledby="info-dialog-title">
            <div className="modal-head">
              <div>
                <h3 id="info-dialog-title">{title}</h3>
                {description && <p>{description}</p>}
              </div>
              <button type="button" className="modal-close" onClick={() => setOpen(false)} aria-label="Fermer"><X size={18} aria-hidden="true" /></button>
            </div>
            <div ref={bodyRef} className="modal-body">{children}</div>
            <div className="modal-footer">
              {footerNote && <p className="modal-footer-note">{footerNote}</p>}
              <button type="button" className="button-dark" onClick={() => setOpen(false)}>Fermer</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

export function FieldBox({ label, htmlFor, error, hint, wide = false, children }: {
  label: ReactNode; htmlFor?: string; error?: string; hint?: ReactNode; wide?: boolean; children: ReactNode;
}) {
  return (
    <div className={`form-field ${wide ? "wide" : ""} ${error ? "has-error" : ""}`}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <p className="field-error" role="alert">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

// Required confirmation checkbox: bold statement + small explanation.
export function ConfirmCheck({ name, title, detail, error }: { name: string; title: ReactNode; detail?: ReactNode; error?: string }) {
  return (
    <div className={`form-field wide ${error ? "has-error" : ""}`}>
      <label className="confirm-check">
        <input type="checkbox" name={name} value="1" />
        <span><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
      </label>
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}
