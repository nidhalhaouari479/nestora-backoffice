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
import { RENT_SOURCES_NESTORA, RENT_SOURCES_OWNER, STUDENT_RENT_SOURCES_NESTORA, STUDENT_RENT_SOURCES_OWNER, tnd } from "@/lib/finance-shared";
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

// Encaissement vérifié (mandat AlmaDwell) ou paiement déclaré par le propriétaire (client responsable).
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
  if (amount >= line.remaining - 0.001) await closeStudentSubmissions(line.id, staff);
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

// ---------------------------------------------------------------------------
// Démarches des étudiants (Mon loyer) — tables de 202612080041_student_rent.sql.
// L'étudiant est notifié par les triggers de la base à chaque changement de statut.
// ---------------------------------------------------------------------------
// A month fully paid through « Enregistrer un encaissement » closes the student's open démarche (cash ready or proof
// sent): it becomes validated and the student is notified. Ignored before the migration.
async function closeStudentSubmissions(statementId: string, staff: { userId: string; fullName: string }) {
  const { error } = await getSupabaseAdmin().from("rent_submissions").update({
    status: "validated", reviewed_by: staff.userId, reviewed_by_name: staff.fullName, reviewed_at: new Date().toISOString(),
  } as never).eq("statement_id", statementId).in("status", ["ready", "submitted"]);
  if (error && !/rent_submissions/.test(error.message)) console.error(`[rent_submissions] ${error.message}`);
}

const STUDENT_MISSING = "Démarche introuvable ou tables absentes (migration 202612080041_student_rent.sql).";

type SubmissionRow = {
  id: string; reference: string; statement_id: string; status: string; method: "bank" | "cash"; amount_tnd: number | null; paid_on: string | null;
  proof_path: string | null; collector_declared_at: string | null;
};

async function loadSubmission(id: string) {
  const { data } = await getSupabaseAdmin().from("rent_submissions")
    .select("id, reference, statement_id, status, method, amount_tnd, paid_on, proof_path, collector_declared_at").eq("id", id).maybeSingle();
  return data as SubmissionRow | null;
}

// « Valider le paiement transmis » : le justificatif de l'étudiant devient un paiement enregistré sur le relevé,
// après contrôle indépendant (relevé AlmaDwell / journal de caisse en mandat, confirmation du propriétaire sinon).
export async function validateStudentPaymentAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "rents");
  const submission = await loadSubmission(text(formData, "submission_id"));
  if (!submission) return fail(formData, STUDENT_MISSING);
  if (submission.status !== "submitted") return fail(formData, "Ce justificatif n’est plus en attente de vérification.");
  const line = await loadLine(submission.statement_id);
  if (!line) return fail(formData, MISSING);
  const nestora = line.management_mode === "delegated";
  const amount = Number(submission.amount_tnd ?? 0);
  const date = submission.paid_on ?? "";
  const reference = text(formData, "reference").slice(0, 70);
  const source = text(formData, "source");

  if (!Number.isFinite(amount) || amount <= 0 || amount > line.remaining + 0.001) {
    return fail(formData, `Le montant déclaré (${tnd(amount)}) dépasse le solde de ${tnd(line.remaining)}. Demander une correction.`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayInTunis()) return fail(formData, "Date de paiement déclarée invalide. Demander une correction.");
  if (reference.length < 4) return fail(formData, "Saisir la référence de la transaction ou du reçu (au moins 4 caractères).");
  if (await referenceOwner(reference)) return fail(formData, "Cette référence est déjà attribuée à un autre paiement.");
  const sources: readonly string[] = nestora ? STUDENT_RENT_SOURCES_NESTORA : STUDENT_RENT_SOURCES_OWNER;
  if (!sources.includes(source) || formData.get("confirm") !== "1") return fail(formData, "Indiquer la source du contrôle et confirmer la vérification.");

  const id = randomUUID();
  if (!(await claimReference(reference, "rent_payment", id, staff))) return fail(formData, "Cette référence est déjà attribuée à un autre paiement.");
  const admin = getSupabaseAdmin();
  const { error } = await admin.from("rent_payments").insert({
    id, statement_id: line.id, amount_tnd: amount, paid_on: date, reference,
    source: `${source} · justificatif étudiant ${submission.reference}`.slice(0, 160),
    kind: nestora ? "verified" : "reported", file_path: submission.proof_path,
    recorded_by: staff.userId, recorded_by_name: nestora ? staff.fullName : `Confirmé par le propriétaire · ${staff.fullName}`,
    ...(nestora ? { verified_at: new Date().toISOString(), verified_by: staff.userId, verified_by_name: staff.fullName } : {}),
  } as never);
  if (error) {
    await releaseReferences("rent_payment", id);
    return fail(formData, `Enregistrement impossible : ${error.message}`);
  }
  const { error: updateError } = await admin.from("rent_submissions").update({
    status: "validated", rent_payment_id: id, reviewed_by: staff.userId, reviewed_by_name: staff.fullName, reviewed_at: new Date().toISOString(), correction_note: null,
  } as never).eq("id", submission.id).eq("status", "submitted");
  if (updateError) console.error(`[rent_submissions] ${updateError.message}`);
  await syncStatementStatus(line.id);
  await logFinanceEvent("statement", line.id, "Paiement transmis par l’étudiant validé", `${submission.reference} · ${tnd(amount)} · ${date} · ${reference} · ${source}`, staff);
  await audit("landlord_statement_updated", staff.userId, "rents", { statement: line.id, submission: submission.id, action: "student_payment_validated" });
  back(formData, { id: line.id, saved: nestora ? "rent_verified" : "rent_checked" });
}

// « Demander une correction » : le justificatif reste non validé ; l'étudiant reçoit le motif et renvoie un document.
export async function requestStudentCorrectionAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "rents");
  const submission = await loadSubmission(text(formData, "submission_id"));
  if (!submission) return fail(formData, STUDENT_MISSING);
  if (submission.status !== "submitted") return fail(formData, "Ce justificatif n’est plus en attente de vérification.");
  const note = text(formData, "note").slice(0, 600);
  if (note.length < 8) return fail(formData, "Expliquer à l’étudiant ce qui doit être corrigé (au moins 8 caractères).");
  const { error } = await getSupabaseAdmin().from("rent_submissions").update({
    status: "correction", correction_note: note, reviewed_by: staff.userId, reviewed_by_name: staff.fullName, reviewed_at: new Date().toISOString(),
  } as never).eq("id", submission.id).eq("status", "submitted");
  if (error) return fail(formData, `Enregistrement impossible : ${error.message}`);
  await logFinanceEvent("statement", submission.statement_id, "Correction demandée à l’étudiant", `${submission.reference} · ${note}`, staff);
  await audit("landlord_statement_updated", staff.userId, "rents", { statement: submission.statement_id, submission: submission.id, action: "student_correction_requested" });
  back(formData, { id: submission.statement_id, saved: "updated" });
}

// « Déclaration du collecteur (non validante) » : le collecteur (agent AlmaDwell ou propriétaire autorisé) déclare
// avoir reçu le loyer. Aucun paiement n'est enregistré : la validation reste nécessaire.
export async function collectorDeclarationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "rents");
  const line = await loadLine(text(formData, "id"));
  if (!line) return fail(formData, MISSING);
  if (line.remaining <= 0) return fail(formData, "Ce loyer est déjà entièrement réglé.");
  const collector = text(formData, "collector").slice(0, 120);
  const note = text(formData, "note").slice(0, 600);
  if (collector.length < 2) return fail(formData, "Indiquer qui a collecté le loyer.");
  if (formData.get("confirm") !== "1") return fail(formData, "Confirmer que cette déclaration ne vaut pas validation.");

  const admin = getSupabaseAdmin();
  const now = new Date().toISOString();
  const declaredBy = `${collector} · saisi par ${staff.fullName}`.slice(0, 200);
  const { data: open, error: openError } = await admin.from("rent_submissions").select("id, reference, collector_declared_at")
    .eq("statement_id", line.id).in("status", ["ready", "submitted"]).maybeSingle();
  if (openError) return fail(formData, STUDENT_MISSING);
  const current = open as { id: string; reference: string; collector_declared_at: string | null } | null;
  if (current?.collector_declared_at) return fail(formData, "La remise est déjà déclarée par le collecteur pour cette démarche.");

  if (current) {
    const { error } = await admin.from("rent_submissions").update({
      collector_declared_at: now, collector_declared_by_name: declaredBy, collector_note: note || null,
    } as never).eq("id", current.id);
    if (error) return fail(formData, `Enregistrement impossible : ${error.message}`);
  } else {
    const { data: lease } = await admin.from("landlord_statements").select("lease_contract_id, lease_contracts(student_id)").eq("id", line.id).maybeSingle();
    const row = lease as { lease_contract_id: string; lease_contracts: { student_id: string | null } | null } | null;
    const studentId = row?.lease_contracts?.student_id;
    if (!row || !studentId) return fail(formData, "Ce contrat n’est relié à aucun compte étudiant : consigner la remise dans l’historique du relevé.");
    const { error } = await admin.from("rent_submissions").insert({
      statement_id: line.id, lease_contract_id: row.lease_contract_id, student_id: studentId, method: "cash", status: "ready",
      collector_declared_at: now, collector_declared_by_name: declaredBy, collector_note: note || null,
    } as never);
    if (error) return fail(formData, `Enregistrement impossible : ${error.message}`);
  }
  await logFinanceEvent("statement", line.id, "Déclaration du collecteur (non validante)", `${collector}${note ? ` · ${note}` : ""}`, staff);
  await audit("landlord_statement_updated", staff.userId, "rents", { statement: line.id, action: "collector_declaration" });
  back(formData, { id: line.id, saved: "updated" });
}

// « Accorder / Refuser le délai demandé ».
export async function decideStudentDelayAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "rents");
  const decision = text(formData, "decision");
  const note = text(formData, "note").slice(0, 600);
  if (decision !== "approved" && decision !== "rejected") return fail(formData, "Décision invalide.");
  if (decision === "rejected" && note.length < 5) return fail(formData, "Indiquer le motif du refus communiqué à l’étudiant.");
  const admin = getSupabaseAdmin();
  const { data } = await admin.from("rent_delay_requests").select("id, statement_id, status, requested_date").eq("id", text(formData, "delay_id")).maybeSingle();
  const delay = data as { id: string; statement_id: string; status: string; requested_date: string | null } | null;
  if (!delay) return fail(formData, STUDENT_MISSING);
  if (delay.status !== "pending") return fail(formData, "Cette demande a déjà été traitée.");
  const { error } = await admin.from("rent_delay_requests").update({
    status: decision, decision_note: note || null, decided_by: staff.userId, decided_by_name: staff.fullName, decided_at: new Date().toISOString(),
  } as never).eq("id", delay.id).eq("status", "pending");
  if (error) return fail(formData, `Enregistrement impossible : ${error.message}`);
  await logFinanceEvent("statement", delay.statement_id, decision === "approved" ? "Délai accordé" : "Délai refusé",
    decision === "approved" ? `Nouvelle échéance ${delay.requested_date}${note ? ` · ${note}` : ""}` : note, staff);
  await audit("landlord_statement_updated", staff.userId, "rents", { statement: delay.statement_id, delay: delay.id, action: `delay_${decision}` });
  back(formData, { id: delay.statement_id, saved: "updated" });
}

// « Passer au mois suivant (après validation) » : crée l'échéance du mois suivant pour ce bail (sans doublon).
export async function openNextMonthAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlord_finance.manage", "rents");
  const id = text(formData, "id");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("staff_rent_open_next_month", { p_statement: id } as never);
  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") return fail(formData, "Fonction absente : applique la migration 202612080041_student_rent.sql.");
    if (error.message === "not_paid") return fail(formData, "Le loyer de ce mois n’est pas encore entièrement réglé.");
    if (error.message === "lease_ended") return fail(formData, "Le contrat ne couvre pas le mois suivant.");
    return fail(formData, `Ouverture impossible : ${error.message}`);
  }
  const nextId = String(data ?? "");
  await logFinanceEvent("statement", id, "Mois suivant ouvert", nextId || null, staff);
  await audit("landlord_statement_updated", staff.userId, "rents", { statement: id, next: nextId, action: "next_month_opened" });
  const { data: next } = await getSupabaseAdmin().from("landlord_statements").select("month").eq("id", nextId).maybeSingle();
  const month = (next as { month: string } | null)?.month?.slice(0, 7);
  back(formData, { ...(month ? { m: month } : {}), id: nextId || id, saved: "generated" });
}
