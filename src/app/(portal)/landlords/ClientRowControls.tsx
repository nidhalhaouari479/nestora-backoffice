"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { notify } from "@/components/FeedbackHost";
import type { LandlordVerification } from "@/lib/catalog-shared";
import { cycleLandlordVerificationAction, toggleLandlordActiveAction } from "./actions";

const VERIFICATION: Record<LandlordVerification, { label: string; tone: string }> = {
  approved: { label: "Approuvé", tone: "success" },
  pending: { label: "À vérifier", tone: "warning" },
  rejected: { label: "Refusé", tone: "danger" },
};
const NEXT: Record<LandlordVerification, LandlordVerification> = { approved: "pending", pending: "rejected", rejected: "approved" };

// Actif ↔ Inactif on click. Read-only pill without the landlords.manage permission.
export function StatusPill({ id, active, editable }: { id: string; active: boolean; editable: boolean }) {
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(active);
  const pill = <span className={`pill ${shown ? "pill-success" : "pill-neutral"}`}>{shown ? "Actif" : "Inactif"}</span>;
  if (!editable) return pill;
  return (
    <button type="button" className="pill-button" disabled={pending} aria-busy={pending}
      title={shown ? "Cliquer pour désactiver le client" : "Cliquer pour réactiver le client"}
      onClick={() => startTransition(async () => {
        setShown(!shown);
        const result = await toggleLandlordActiveAction(id);
        if (result.error) notify.error(result.error);
      })}>
      {pill}
    </button>
  );
}

// Approuvé → À vérifier → Refusé → Approuvé, one step per click.
export function VerificationPill({ id, status, editable }: { id: string; status: LandlordVerification; editable: boolean }) {
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(status);
  const info = VERIFICATION[shown] ?? VERIFICATION.pending;
  const pill = <span className={`pill pill-${info.tone}`}>{info.label}</span>;
  if (!editable) return pill;
  return (
    <button type="button" className="pill-button" disabled={pending} aria-busy={pending}
      title={`Cliquer pour passer à « ${VERIFICATION[NEXT[shown] ?? "pending"].label} »`}
      onClick={() => startTransition(async () => {
        setShown(NEXT[shown] ?? "pending");
        const result = await cycleLandlordVerificationAction(id);
        if (result.error) notify.error(result.error);
      })}>
      {pill}
    </button>
  );
}

// "Voir la fiche" + menu (Contrats, Finances, Calendrier, Modifier). The menu is rendered in a portal
// so the table's horizontal scroll container cannot clip it.
export function RowActions({ id, canManage }: { id: string; canManage: boolean }) {
  const [position, setPosition] = useState<{ top: number; right: number } | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const open = position !== null;

  useEffect(() => {
    if (!open) return;
    const close = () => setPosition(null);
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !toggle.current?.contains(target)) close();
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  function onToggle() {
    if (open) return setPosition(null);
    const rect = toggle.current?.getBoundingClientRect();
    if (rect) setPosition({ top: rect.bottom + 6, right: window.innerWidth - rect.right });
  }

  const items = [
    { href: `/landlords/${id}`, label: "Voir la fiche" },
    { href: `/landlords/${id}/contracts`, label: "Contrats" },
    { href: `/landlords/${id}/finances`, label: "Finances" },
    { href: `/landlords/${id}/calendar`, label: "Calendrier" },
    ...(canManage ? [{ href: `/landlords/${id}`, label: "Modifier le client" }] : []),
  ];

  return (
    <div className="row-actions">
      <Link href={`/landlords/${id}`} className="button-outline button-small">Voir la fiche</Link>
      <button ref={toggle} type="button" className="button-outline button-small row-actions-toggle" aria-haspopup="menu" aria-expanded={open}
        aria-label="Plus d’actions" onClick={onToggle}>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {position && createPortal(
        <div ref={menu} className="row-actions-menu" role="menu" style={{ top: position.top, right: position.right }}>
          {items.map((item) => (
            <Link key={item.label} href={item.href} role="menuitem" onClick={() => setPosition(null)}>{item.label}</Link>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
