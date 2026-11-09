"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Loader2, X } from "lucide-react";

// Popup rendered in document.body: it is never inside the page form (no nested <form>).
// Enter in a field = submit, Escape or a click on the backdrop = close.
export function QuickModal({ title, description, busy, error, submitLabel, onSubmit, onClose, children }: {
  title: string; description?: string; busy: boolean; error?: string; submitLabel: string;
  onSubmit: () => void; onClose: () => void; children: ReactNode;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bodyRef.current?.querySelector<HTMLElement>("input, select")?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal modal-md" role="dialog" aria-modal="true" aria-labelledby="quick-modal-title">
        <div className="modal-head">
          <div>
            <h3 id="quick-modal-title">{title}</h3>
            {description && <p>{description}</p>}
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Fermer"><X size={18} aria-hidden="true" /></button>
        </div>
        <div ref={bodyRef} className="modal-body"
          onKeyDown={(event) => { if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") { event.preventDefault(); onSubmit(); } }}>
          {error && <p className="notice notice-error form-banner" role="alert">{error}</p>}
          {children}
        </div>
        <div className="modal-footer">
          <button type="button" className="button-outline" onClick={onClose}>Annuler</button>
          <button type="button" className="button-dark" onClick={onSubmit} disabled={busy}>
            {busy && <Loader2 className="spin" size={16} aria-hidden="true" />}{submitLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
