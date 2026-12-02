"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { todayInTunis } from "@/lib/calendar";
import { formValues, type ActionState } from "@/lib/forms";
import { RENT_SOURCES_NESTORA, RENT_SOURCES_OWNER, tnd } from "@/lib/finance-shared";
import { claimReference, logFinanceEvent, proofFile, referenceOwner, releaseReferences, uploadProof, validateProof } from "@/lib/finance";
import { syncStatementStatus } from "@/lib/finance-rents";

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function fail(formData: FormData, error: string): ActionState {
  return { error, values: formValues(formData) };
}

function back(formData: FormData, params: Record<string, string>): never {
  const target = text(formData, "return_to");
  const url = new URL(target.startsWith("/rents") ? target : "/rents", "http://local");
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  revalidatePath("/", "layout");
  redirect(`${url.pathname}${url.search}`);
}

type Line = { id: string; management_mode: "direct" | "delegated"; rent_tnd: number; month: string; reminder_dates: string[] | null };

async function loadLine(id: string) {
  const admin = getSupabaseAdmin();
  const { data } = await admin.from("landlord_statements").select("id, management_mode, rent_tnd, month, reminder_dates").eq("id", id).maybeSingle();
  if (!data) return null;
  const line = data as Line;
  const { data: payments } = await admin.from("rent_payments").select("amount_tnd").eq("statement_id", id);
  const received = ((payments ?? []) as { amount_tnd: number }[]).reduce((sum, item) => sum + Number(item.amount_tnd), 0);
  return { ...line, rent: Number(line.rent_tnd), remaining: Math.max(0, Math.round((Number(line.rent_tnd) - received) * 100) / 100) };
}

const MISSING = "Relevé introuvable ou tables finances absentes (migration 202611240002_finance_operations.sql).";

// Générer le mois : une échéance par contrat actif et par mois, sans doublon, aucun paiement ajouté.
export async function generateMonthAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "rents");
  const month = text(formData, "month");
  if (!/^\d{4}-\d{2}$/.test(month)) return fail(formData, "Choisis un mois.");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("staff_generate_landlord_statements", { p_month: `${month}-01`, p_landlord_id: null } as never);
  if (error) return fail(formData, `Génération impossible : ${error.message}`);
  const created = Number(data ?? 0);
  if (created === 0) return fail(formData, "Aucune nouvelle échéance à créer.");
  await audit("landlord_statements_generated", staff.userId, "rents", { month, created });
  back(formData, { m: month, saved: "generated" });
}

// Encaissement vérifié (mandat Nestora) ou paiement déclaré par le propriétaire (client responsable).
export async function recordRentPaymentAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "rents");
  const line = await loadLine(text(formData, "id"));
  if (!line) return fail(formData, MISSING);
  const nestora = line.management_mode === "delegated";
  const amount = Number(text(formData, "amount").replace(",", "."));
  const date = text(formData, "paid_on");
  const reference = text(formData, "reference").slice(0, 70);
  const source = text(formData, "source");

  if (!Number.isFinite(amount) || amount <= 0 || amount > line.remaining + 0.001) {
    return fail(formData, `Le montant doit être supérieur à 0 et ne pas dépasser le solde de ${tnd(line.remaining)}.`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayInTunis()) return fail(formData, "Saisir une date réelle qui ne soit pas future.");
  if (reference.length < 4) return fail(formData, "Saisir une référence de transaction valide (au moins 4 caractères).");
  if (await referenceOwner(reference)) return fail(formData, "Cette référence est déjà attribuée à un autre paiement.");
  const sources: readonly string[] = nestora ? RENT_SOURCES_NESTORA : RENT_SOURCES_OWNER;
  if (!sources.includes(source) || formData.get("confirm") !== "1") return fail(formData, "Indiquer la source et confirmer le contrôle correspondant.");

  const file = proofFile(formData);
  if (file) {
    const error = validateProof(file);
    if (error) return fail(formData, error);
  }

  const id = randomUUID();
  if (!(await claimReference(reference, "rent_payment", id, staff))) return fail(formData, "Cette référence est déjà attribuée à un autre paiement.");
  let filePath: string | null = null;
  try {
    if (file) filePath = await uploadProof("rent", line.id, file);
  } catch (error) {
    await releaseReferences("rent_payment", id);
    return fail(formData, error instanceof Error ? error.message : "Envoi du justificatif impossible.");
  }

  const { error } = await getSupabaseAdmin().from("rent_payments").insert({
    id, statement_id: line.id, amount_tnd: amount, paid_on: date, reference, source, kind: nestora ? "verified" : "reported", file_path: filePath,
    recorded_by: staff.userId, recorded_by_name: nestora ? staff.fullName : "Déclaration propriétaire",
    ...(nestora ? { verified_at: new Date().toISOString(), verified_by: staff.userId, verified_by_name: staff.fullName } : {}),
  } as never);
  if (error) {
    await releaseReferences("rent_payment", id);
    return fail(formData, `Enregistrement impossible : ${error.message}`);
  }
  await syncStatementStatus(line.id);
  await logFinanceEvent("statement", line.id, nestora ? "Encaissement vérifié" : "Paiement déclaré par le propriétaire", `${tnd(amount)} · ${date} · ${reference} · ${source}`, staff);
  back(formData, { id: line.id, saved: nestora ? "rent_verified" : "rent_reported" });
}

// Contrôle d'une déclaration du propriétaire avec une référence indépendante (relevé, reçu signé).
export async function verifyDeclarationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "rents");
  const paymentId = text(formData, "payment_id");
  const reference = text(formData, "verification_reference").slice(0, 70);
  if (reference.length < 5) return fail(formData, "Référence indépendante requise.");
  const admin = getSupabaseAdmin();
  const { data } = await admin.from("rent_payments").select("id, statement_id, kind, reference").eq("id", paymentId).maybeSingle();
  const payment = data as { id: string; statement_id: string; kind: string; reference: string } | null;
  if (!payment) return fail(formData, MISSING);
  if (payment.kind === "verified") return fail(formData, "Ce paiement est déjà vérifié.");
  const { error } = await admin.from("rent_payments").update({
    kind: "verified", verification_reference: reference, verified_at: new Date().toISOString(), verified_by: staff.userId, verified_by_name: staff.fullName,
  } as never).eq("id", payment.id);
  if (error) return fail(formData, `Enregistrement impossible : ${error.message}`);
  await syncStatementStatus(payment.statement_id);
  await logFinanceEvent("statement", payment.statement_id, "Déclaration vérifiée", `${payment.reference} · référence indépendante ${reference}`, staff);
  back(formData, { id: payment.statement_id, saved: "rent_checked" });
}

// La relance est envoyée depuis la messagerie ; on consigne seulement sa date.
export async function logReminderAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "rents");
  const line = await loadLine(text(formData, "id"));
  if (!line) return fail(formData, MISSING);
  const today = todayInTunis();
  const dates = [...new Set([...(line.reminder_dates ?? []), today])];
  const { error } = await getSupabaseAdmin().from("landlord_statements").update({ reminder_dates: dates } as never).eq("id", line.id);
  if (error) return fail(formData, `Enregistrement impossible : ${error.message}`);
  await logFinanceEvent("statement", line.id, "Relance consignée", today, staff);
  back(formData, { id: line.id, saved: "reminder" });
}
