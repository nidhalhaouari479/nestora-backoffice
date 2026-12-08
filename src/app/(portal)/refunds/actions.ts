"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { todayInTunis } from "@/lib/calendar";
import { formValues, type ActionState } from "@/lib/forms";
import { APPROVER_ROLES, CORRECTION_SOURCES, REFUND_METHODS, round2, sameAmount, tnd2 } from "@/lib/finance-shared";
import { claimReference, logFinanceEvent, referenceOwner, releaseReferences } from "@/lib/finance";

// « Remboursements & corrections » : décision → approbation par un responsable distinct → exécution
// réellement constatée → clôture. Le paiement d'origine n'est jamais modifié ni supprimé.

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function fail(formData: FormData, error: string): ActionState {
  return { error, values: formValues(formData) };
}

function back(formData: FormData, id: string, saved: string): never {
  const target = text(formData, "return_to");
  const url = new URL(target.startsWith("/refunds") ? target : "/refunds", "http://local");
  url.searchParams.set("id", id);
  url.searchParams.set("saved", saved);
  revalidatePath("/", "layout");
  redirect(`${url.pathname}${url.search}`);
}

const MISSING = "Dossier introuvable ou tables finances absentes (migration 202611240002_finance_operations.sql).";

type CaseRow = {
  id: string; reference: string; status: string; kind: "refund" | "correction"; payment_id: string; decision_kind: string | null;
  refund_tnd: number | null; retained_tnd: number | null; corrected_tnd: number | null; maker_id: string | null;
};
type PaymentRow = { id: string; reference: string; amount_tnd: number; verified_amount_tnd: number | null; recipient: string; review_status: string };

async function loadCase(id: string) {
  const admin = getSupabaseAdmin();
  const { data } = await admin.from("finance_cases").select("id, reference, status, kind, payment_id, decision_kind, refund_tnd, retained_tnd, corrected_tnd, maker_id").eq("id", id).maybeSingle();
  if (!data) return null;
  const row = data as CaseRow;
  const { data: payment } = await admin.from("payments").select("id, reference, amount_tnd, verified_amount_tnd, recipient, review_status").eq("id", row.payment_id).maybeSingle();
  if (!payment) return null;
  const p = payment as PaymentRow;
  return { row, payment: p, amount: Number(p.verified_amount_tnd ?? p.amount_tnd) };
}

export async function createCaseAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("payments.approve", "refunds");
  const paymentId = text(formData, "payment_id");
  const kind = text(formData, "kind") === "correction" ? "correction" : "refund";
  const reason = text(formData, "reason").slice(0, 600);
  if (!paymentId || reason.length < 8) return fail(formData, "Sélectionnez un paiement et précisez la raison (8 caractères minimum).");

  const admin = getSupabaseAdmin();
  const { data } = await admin.from("payments").select("id, reference, review_status, rental_cases(status)").eq("id", paymentId).maybeSingle();
  const payment = data as unknown as { id: string; reference: string; review_status: string; rental_cases: { status: string } | null } | null;
  if (!payment || payment.review_status !== "verified") return fail(formData, "Utiliser uniquement un paiement déjà vérifié.");
  if (kind === "refund" && payment.rental_cases?.status !== "cancelled") {
    return fail(formData, "Le remboursement nécessite un dossier annulé. Utilisez une correction pour un paiement encore actif.");
  }
  const { data: open } = await admin.from("finance_cases").select("id").eq("payment_id", paymentId).in("status", ["review", "pending", "approved"]).limit(1);
  if ((open ?? []).length > 0) return fail(formData, "Une demande non clôturée existe déjà pour ce paiement.");

  const { count } = await admin.from("finance_cases").select("id", { count: "exact", head: true });
  const id = randomUUID();
  let reference = `FIN-${2201 + (count ?? 0)}`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { error } = await admin.from("finance_cases").insert({
      id, reference, payment_id: paymentId, kind, status: "review", reason,
      origin: kind === "refund" ? "Annulation du dossier" : "Contrôle de paiement",
      created_by: staff.userId, created_by_name: staff.fullName,
    } as never);
    if (!error) {
      await logFinanceEvent("finance_case", id, "Demande créée", reason, staff);
      back(formData, id, "case_created");
    }
    if (error.code !== "23505") return fail(formData, `Création impossible : ${error.message}`);
    if (error.message.includes("one_open")) return fail(formData, "Une demande non clôturée existe déjà pour ce paiement.");
    reference = `FIN-${2201 + (count ?? 0) + attempt + 1}-${randomUUID().slice(0, 3).toUpperCase()}`;
  }
  return fail(formData, "Création impossible : référence déjà utilisée, réessayez.");
}

// Définir le traitement (statut « À examiner » → « En attente d’approbation »).
export async function decideCaseAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("payments.approve", "refunds");
  const loaded = await loadCase(text(formData, "id"));
  if (!loaded) return fail(formData, MISSING);
  const { row, amount } = loaded;
  if (row.status !== "review") return fail(formData, "Ce dossier n’est plus à examiner.");
  const note = text(formData, "note").slice(0, 550);
  if (note.length < 8) return fail(formData, "Indiquez un motif précis (au moins 8 caractères).");

  let changes: Record<string, unknown>;
  let summary: string;
  if (row.kind === "refund") {
    const decision = text(formData, "decision") === "retain" ? "retain" : "refund";
    const refund = decision === "retain" ? 0 : Number(text(formData, "refund").replace(",", "."));
    if (!Number.isFinite(refund) || refund < 0 || refund > amount + 0.001 || (decision === "refund" && refund === 0)) {
      return fail(formData, "Le montant à rembourser doit être compris entre 0 et la somme reçue.");
    }
    const retained = round2(amount - refund);
    changes = { decision_kind: decision, refund_tnd: round2(refund), retained_tnd: retained, corrected_tnd: null };
    summary = `Remboursement de ${tnd2(refund)} ; montant conservé ${tnd2(retained)}.`;
  } else {
    const raw = text(formData, "corrected").replace(",", ".");
    const corrected = Number(raw);
    if (!raw || !Number.isFinite(corrected) || corrected < 0) return fail(formData, "Saisissez un montant corrigé valide.");
    if (sameAmount(corrected, amount)) return fail(formData, "Le montant corrigé doit être différent du montant initial.");
    changes = { decision_kind: "correction", corrected_tnd: round2(corrected), refund_tnd: null, retained_tnd: null };
    summary = `Correction proposée : ${tnd2(amount)} → ${tnd2(corrected)}.`;
  }
  const { error } = await getSupabaseAdmin().from("finance_cases").update({
    ...changes, decision_note: note, status: "pending", maker_id: staff.userId, maker_name: staff.fullName, decided_at: new Date().toISOString(),
  } as never).eq("id", row.id).eq("status", "review");
  if (error) return fail(formData, `Enregistrement impossible : ${error.message}`);
  await logFinanceEvent("finance_case", row.id, "Proposition soumise", `${summary} ${note}`, staff);
  back(formData, row.id, "case_submitted");
}

export async function approveCaseAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("payments.approve", "refunds");
  const loaded = await loadCase(text(formData, "id"));
  if (!loaded) return fail(formData, MISSING);
  const { row } = loaded;
  if (row.status !== "pending") return fail(formData, "Ce dossier n’attend pas d’approbation.");
  if (!APPROVER_ROLES.includes(staff.role)) return fail(formData, "Seul le responsable finances peut approuver.");
  if (row.maker_id === staff.userId) return fail(formData, "Le proposant ne peut pas approuver sa propre demande.");
  if (formData.get("confirm") !== "1") return fail(formData, "Vous devez confirmer le contrôle de la demande.");
  const note = text(formData, "note").slice(0, 500) || "Montant et justification approuvés. L’exécution reste à enregistrer.";
  const { error } = await getSupabaseAdmin().from("finance_cases").update({
    status: "approved", approver_id: staff.userId, approver_name: staff.fullName, approved_at: new Date().toISOString(),
  } as never).eq("id", row.id).eq("status", "pending");
  if (error) return fail(formData, `Enregistrement impossible : ${error.message}`);
  await logFinanceEvent("finance_case", row.id, "Traitement approuvé", note, staff);
  back(formData, row.id, "case_approved");
}

export async function refuseCaseAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("payments.approve", "refunds");
  const loaded = await loadCase(text(formData, "id"));
  if (!loaded) return fail(formData, MISSING);
  const { row } = loaded;
  if (row.status !== "pending") return fail(formData, "Ce dossier n’attend pas d’approbation.");
  if (!APPROVER_ROLES.includes(staff.role)) return fail(formData, "Seul le responsable finances peut refuser une proposition.");
  const reason = text(formData, "reason").slice(0, 500);
  if (reason.length < 8) return fail(formData, "Indiquez un motif de refus précis (au moins 8 caractères).");
  const { error } = await getSupabaseAdmin().from("finance_cases").update({ status: "refused" } as never).eq("id", row.id).eq("status", "pending");
  if (error) return fail(formData, `Enregistrement impossible : ${error.message}`);
  await logFinanceEvent("finance_case", row.id, "Décision refusée", reason, staff);
  back(formData, row.id, "case_refused");
}

// Constater l'exécution réelle : remboursement effectué, retenue, ou correction vérifiée.
export async function executeCaseAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("payments.approve", "refunds");
  const loaded = await loadCase(text(formData, "id"));
  if (!loaded) return fail(formData, MISSING);
  const { row, payment, amount } = loaded;
  if (row.status !== "approved") return fail(formData, "Ce dossier n’est pas approuvé.");
  const admin = getSupabaseAdmin();
  const now = new Date().toISOString();
  const collector = payment.recipient === "landlord" ? "Propriétaire" : "AlmaDwell";
  let changes: Record<string, unknown>;
  let action: string;
  let note: string;
  let reference: string | null = null;

  if (row.decision_kind === "retain") {
    if (formData.get("confirm") !== "1") return fail(formData, "Confirmez la décision de conservation.");
    changes = { execution_amount_tnd: 0, execution_reference: "Sans transfert" };
    action = "Retenue financière constatée";
    note = `Aucun remboursement. ${tnd2(Number(row.retained_tnd ?? amount))} conservés selon la décision approuvée.`;
  } else {
    const date = text(formData, "date");
    reference = text(formData, "reference").slice(0, 65);
    const today = todayInTunis();
    if (row.decision_kind === "refund") {
      const executed = Number(text(formData, "amount").replace(",", "."));
      const method = text(formData, "method");
      if (!sameAmount(executed, Number(row.refund_tnd))) return fail(formData, "Le montant remboursé doit être égal au montant approuvé.");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || !(REFUND_METHODS as readonly string[]).includes(method) || reference.length < 4) {
        return fail(formData, "Renseignez la date, la méthode et une référence réelle de transfert.");
      }
      if (formData.get("confirm") !== "1") return fail(formData, "Confirmez la vérification indépendante du remboursement effectif.");
      changes = { execution_date: date, execution_method: method, execution_reference: reference, execution_amount_tnd: executed };
      action = "Remboursement confirmé";
      note = `${tnd2(executed)} remboursés par ${collector} · ${reference}. Ajustement des soldes et du règlement propriétaire enregistré.`;
    } else {
      const source = text(formData, "source");
      if (!(CORRECTION_SOURCES as readonly string[]).includes(source) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || reference.length < 4) {
        return fail(formData, "Renseignez la source vérifiée, la date et une référence de rapprochement.");
      }
      if (formData.get("confirm") !== "1") return fail(formData, "Confirmez la vérification du montant réel.");
      const ownerSource = source === "Relevé du propriétaire consulté";
      if (payment.recipient === "landlord" && !ownerSource) return fail(formData, "Ce paiement a été perçu par le propriétaire : consultez son justificatif bancaire.");
      if (payment.recipient !== "landlord" && ownerSource) return fail(formData, "Le paiement initial a été reçu par AlmaDwell, pas par le propriétaire.");
      changes = { execution_date: date, execution_method: source, execution_reference: reference, execution_amount_tnd: row.corrected_tnd };
      action = "Correction vérifiée et clôturée";
      note = `Écriture de correction : montant ${tnd2(amount)} → ${tnd2(Number(row.corrected_tnd))}. Source : ${source}. Référence : ${reference}.`;
    }
    if (await referenceOwner(reference)) return fail(formData, "Cette référence de remboursement est déjà utilisée sur un autre dossier.");
    if (!(await claimReference(reference, "finance_case", row.id, staff))) return fail(formData, "Cette référence de remboursement est déjà utilisée sur un autre dossier.");
  }

  const { error } = await admin.from("finance_cases").update({
    ...changes, status: "done", executed_by: staff.userId, executor_name: staff.fullName, executed_at: now,
  } as never).eq("id", row.id).eq("status", "approved");
  if (error) {
    if (reference) await releaseReferences("finance_case", row.id);
    return fail(formData, `Enregistrement impossible : ${error.message}`);
  }
  // A refund actually paid marks the original payment « Remboursé » (the record itself stays unchanged).
  if (row.decision_kind === "refund" && Number(row.refund_tnd) > 0) {
    await admin.from("payments").update({ review_status: "refunded" } as never).eq("id", payment.id);
    await logFinanceEvent("booking_payment", payment.id, "Remboursement exécuté", `${row.reference} · ${note}`, staff);
  }
  await logFinanceEvent("finance_case", row.id, action, note, staff);
  back(formData, row.id, "case_done");
}
