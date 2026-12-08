"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { todayInTunis } from "@/lib/calendar";
import { formValues, type ActionState } from "@/lib/forms";
import { SETTLEMENT_METHODS, round2, tnd } from "@/lib/finance-shared";
import { claimReference, logFinanceEvent, referenceOwner, releaseReferences } from "@/lib/finance";
import { syncStatementStatus } from "@/lib/finance-rents";

// « Commissions & reversements » : la part AlmaDwell et la part propriétaire de chaque loyer du mois,
// et les règlements réellement effectués (jamais déduits d'une simple programmation).

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function fail(formData: FormData, error: string): ActionState {
  return { error, values: formValues(formData) };
}

function back(formData: FormData, id: string, saved: string): never {
  const target = text(formData, "return_to");
  const url = new URL(target.startsWith("/settlements") ? target : "/settlements", "http://local");
  url.searchParams.set("id", id);
  url.searchParams.set("saved", saved);
  revalidatePath("/", "layout");
  redirect(`${url.pathname}${url.search}`);
}

const MISSING = "Écriture introuvable ou tables finances absentes (migration 202611240002_finance_operations.sql).";

// Balance of a line: what AlmaDwell still owes the owner (mandat) or the commission still due (responsable).
async function loadSplit(id: string) {
  const admin = getSupabaseAdmin();
  const [{ data: statement }, { data: payments }, { data: settlements }] = await Promise.all([
    admin.from("landlord_statements").select("id, management_mode, rent_tnd, commission_tnd, net_to_landlord_tnd, payout_scheduled_on, dispute_note").eq("id", id).maybeSingle(),
    admin.from("rent_payments").select("amount_tnd").eq("statement_id", id),
    admin.from("landlord_settlements").select("amount_tnd").eq("statement_id", id),
  ]);
  const row = statement as { id: string; management_mode: "direct" | "delegated"; rent_tnd: number; commission_tnd: number; net_to_landlord_tnd: number; payout_scheduled_on: string | null; dispute_note: string | null } | null;
  if (!row) return null;
  const received = ((payments ?? []) as { amount_tnd: number }[]).reduce((sum, item) => sum + Number(item.amount_tnd), 0);
  const settled = ((settlements ?? []) as { amount_tnd: number }[]).reduce((sum, item) => sum + Number(item.amount_tnd), 0);
  const fullyPaid = received >= Number(row.rent_tnd) - 0.001;
  const owed = row.management_mode === "delegated" ? Number(row.net_to_landlord_tnd) : Number(row.commission_tnd);
  return { ...row, nestora: row.management_mode === "delegated", ready: fullyPaid && !row.dispute_note, balance: fullyPaid ? Math.max(0, round2(owed - settled)) : 0 };
}

function blocked(split: NonNullable<Awaited<ReturnType<typeof loadSplit>>>) {
  if (split.dispute_note) return "Écriture contestée : résolvez le litige avant tout règlement.";
  if (!split.ready) return "Le loyer n’est pas encore intégralement payé : aucun règlement n’est exigible.";
  if (split.balance <= 0) return "Solde entièrement réglé.";
  return null;
}

export async function schedulePayoutAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "settlements");
  const split = await loadSplit(text(formData, "id"));
  if (!split) return fail(formData, MISSING);
  if (!split.nestora) return fail(formData, "La programmation concerne uniquement les mandats AlmaDwell.");
  const reason = blocked(split);
  if (reason) return fail(formData, reason);
  if (split.payout_scheduled_on) return fail(formData, "Déjà programmé.");
  const date = text(formData, "date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < todayInTunis()) return fail(formData, "Sélectionnez une date de programmation valide.");
  const { error } = await getSupabaseAdmin().from("landlord_statements").update({ payout_scheduled_on: date, payout_scheduled_by_name: staff.fullName } as never).eq("id", split.id);
  if (error) return fail(formData, `Enregistrement impossible : ${error.message}`);
  await logFinanceEvent("statement", split.id, "Versement programmé", `${date} · ${tnd(split.balance)}`, staff);
  back(formData, split.id, "scheduled");
}

export async function cancelScheduleAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "settlements");
  const split = await loadSplit(text(formData, "id"));
  if (!split) return fail(formData, MISSING);
  await getSupabaseAdmin().from("landlord_statements").update({ payout_scheduled_on: null, payout_scheduled_by_name: null } as never).eq("id", split.id);
  await logFinanceEvent("statement", split.id, "Programmation annulée", "Le solde reste dû.", staff);
  back(formData, split.id, "unscheduled");
}

// Versement réel au propriétaire (mandat) ou commission réellement reçue (client responsable).
export async function recordSettlementAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "settlements");
  const split = await loadSplit(text(formData, "id"));
  if (!split) return fail(formData, MISSING);
  const reason = blocked(split);
  if (reason) return fail(formData, reason);

  const amount = Number(text(formData, "amount").replace(",", "."));
  const date = text(formData, "paid_on");
  const method = text(formData, "method");
  const reference = text(formData, "reference").toUpperCase().slice(0, 50);
  if (!Number.isFinite(amount) || amount <= 0 || amount > split.balance + 0.001) {
    return fail(formData, "Indiquez un montant supérieur à 0 et inférieur ou égal au solde à régler.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayInTunis() || !(SETTLEMENT_METHODS as readonly string[]).includes(method) || reference.length < 5 || formData.get("confirm") !== "1") {
    return fail(formData, "Complétez les informations du transfert et confirmez la vérification de la preuve.");
  }
  const duplicate = "Cette référence de transaction a déjà été utilisée. Vérifiez qu’il ne s’agit pas d’un doublon.";
  if (await referenceOwner(reference)) return fail(formData, duplicate);

  const id = randomUUID();
  if (!(await claimReference(reference, "settlement", id, staff))) return fail(formData, duplicate);
  const kind = split.nestora ? "payout" : "commission";
  const { error } = await getSupabaseAdmin().from("landlord_settlements").insert({
    id, statement_id: split.id, kind, amount_tnd: round2(amount), paid_on: date, method, reference, recorded_by: staff.userId, recorded_by_name: staff.fullName,
  } as never);
  if (error) {
    await releaseReferences("settlement", id);
    return fail(formData, `Enregistrement impossible : ${error.message}`);
  }
  await getSupabaseAdmin().from("landlord_statements").update({ payout_scheduled_on: null, payout_scheduled_by_name: null, payment_reference: reference } as never).eq("id", split.id);
  await syncStatementStatus(split.id);
  await logFinanceEvent("statement", split.id, split.nestora ? "Versement au propriétaire" : "Commission reçue", `${tnd(amount)} · ${date} · ${method} · ${reference}`, staff);
  back(formData, split.id, split.nestora ? "payout" : "commission");
}

export async function setSettlementDueAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "settlements");
  const split = await loadSplit(text(formData, "id"));
  if (!split) return fail(formData, MISSING);
  const date = text(formData, "date");
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(formData, "Date invalide.");
  await getSupabaseAdmin().from("landlord_statements").update({ settlement_due_on: date || null } as never).eq("id", split.id);
  await logFinanceEvent("statement", split.id, "Échéance contractuelle du règlement", date || "Retirée", staff);
  back(formData, split.id, "updated");
}

// Contester (bloque les règlements) / Résoudre le litige. Chaque motif est consigné.
export async function disputeAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "settlements");
  const split = await loadSplit(text(formData, "id"));
  if (!split) return fail(formData, MISSING);
  const note = text(formData, "note").slice(0, 600);
  if (note.length < 3) return fail(formData, "Indiquez le motif à consigner.");
  const resolving = Boolean(split.dispute_note);
  await getSupabaseAdmin().from("landlord_statements").update(resolving
    ? { dispute_note: null, disputed_at: null } as never
    : { dispute_note: note, disputed_at: new Date().toISOString() } as never).eq("id", split.id);
  await logFinanceEvent("statement", split.id, resolving ? "Litige résolu" : "Litige ouvert", note, staff);
  back(formData, split.id, resolving ? "resolved" : "disputed");
}
