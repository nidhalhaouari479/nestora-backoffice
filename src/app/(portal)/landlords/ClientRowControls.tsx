"use client";

import { useOptimistic, useTransition } from "react";
import Link from "next/link";
import { notify } from "@/components/FeedbackHost";
import { RowMenu } from "@/components/admin/RowMenu";
import { Select } from "@/components/admin/Select";
import type { LandlordVerification } from "@/lib/catalog-shared";
import { setLandlordVerificationAction, toggleLandlordActiveAction } from "./actions";

const VERIFICATION: Record<LandlordVerification, { label: string; tone: string }> = {
  approved: { label: "Approuvé", tone: "success" },
  pending: { label: "À vérifier", tone: "warning" },
  rejected: { label: "Refusé", tone: "danger" },
};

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

// Pill-styled select: the team picks the verification state directly.
export function VerificationPill({ id, status, editable }: { id: string; status: LandlordVerification; editable: boolean }) {
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(status);
  const info = VERIFICATION[shown] ?? VERIFICATION.pending;
  if (!editable) return <span className={`pill pill-${info.tone}`}>{info.label}</span>;
  return (
    <Select className={`pill pill-${info.tone} pill-select${pending ? " is-busy" : ""}`} value={shown} disabled={pending} aria-label="Vérification du client"
      onChange={(event) => {
        const next = event.target.value as LandlordVerification;
        if (next === shown) return;
        startTransition(async () => {
          setShown(next);
          const result = await setLandlordVerificationAction(id, next);
          if (result.error) notify.error(result.error);
        });
      }}>
      {(Object.keys(VERIFICATION) as LandlordVerification[]).map((value) => <option key={value} value={value}>{VERIFICATION[value].label}</option>)}
    </Select>
  );
}

// "Voir la fiche" + menu (Contrats, Finances, Calendrier, Modifier).
export function RowActions({ id, canManage }: { id: string; canManage: boolean }) {
  return (
    <RowMenu primary={<Link href={`/landlords/${id}`} className="button-outline button-small">Voir la fiche</Link>} items={[
      { href: `/landlords/${id}`, label: "Voir la fiche" },
      { href: `/landlords/${id}/contracts`, label: "Contrats" },
      { href: `/landlords/${id}/finances`, label: "Finances" },
      { href: `/landlords/${id}/calendar`, label: "Calendrier" },
      ...(canManage ? [{ href: `/landlords/${id}/edit`, label: "Modifier le client" }] : []),
    ]} />
  );
}
