"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { todayInTunis } from "@/lib/calendar";
import { formValues, type ActionState } from "@/lib/forms";
import { LOCKED_BOOKING, STORED_SOURCE, VERIFY_METHODS, sameAmount, tnd } from "@/lib/finance-shared";
import { claimReference, logFinanceEvent, proofFile, referenceOwner, releaseReferences, uploadProof, validateProof } from "@/lib/finance";

// « Paiements de réservation » : une preuve reçue ne confirme jamais un paiement. Seul un contrôle dans
// une source indépendante (relevé, prestataire, caisse) le passe à « Confirmé ».

type PaymentRow = {
  id: string; reference: string; status: string; review_status: string; expected_tnd: number; amount_tnd: number; recipient: string;
  proof_path: string | null; bank_reference: string | null; issue_note: string | null;
};

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function back(formData: FormData, id: string, saved: string): never {
  const target = text(formData, "return_to");
  const url = new URL(target.startsWith("/booking-payments") ? target : "/booking-payments", "http://local");
  url.searchParams.set("id", id);
  url.searchParams.set("saved", saved);
  revalidatePath("/", "layout");
  redirect(`${url.pathname}${url.search}`);
}

async function load(id: string) {
  const { data } = await getSupabaseAdmin().from("payments")
    .select("id, reference, status, review_status, expected_tnd, amount_tnd, recipient, proof_path, bank_reference, issue_note").eq("id", id).maybeSingle();
  if (!data) return null;
  const row = data as PaymentRow;
  return { ...row, expected_tnd: Number(row.expected_tnd ?? row.amount_tnd), amount_tnd: Number(row.amount_tnd) };
}

function fail(formData: FormData, error: string, fieldErrors?: Record<string, string>): ActionState {
  return { error, fieldErrors, values: formValues(formData) };
}

const MISSING = "Paiement introuvable ou fonctions finances indisponibles (migration 202611240002_finance_operations.sql).";

// Ajouter / remplacer le justificatif. Le statut reste « À vérifier » (ou « Écart » si le montant diffère).
export async function attachProofAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("payments.approve", "booking-payments");
  const payment = await load(text(formData, "id"));
  if (!payment) return fail(formData, MISSING);
  if (LOCKED_BOOKING.includes(payment.review_status)) return fail(formData, "Écriture verrouillée.");

  const file = proofFile(formData);
  if (!file && !payment.proof_path) return fail(formData, "Sélectionnez un fichier justificatif.", { file: "Sélectionnez un fichier justificatif." });
  if (file) {
    const error = validateProof(file);
    if (error) return fail(formData, error, { file: error });
  }
  const claimed = Number(text(formData, "amount").replace(",", "."));
  if (!Number.isFinite(claimed) || claimed <= 0) return fail(formData, "Indiquez un montant valide supérieur à zéro.", { amount: "Montant invalide." });
  const claimedRef = text(formData, "claimed_reference").slice(0, 60) || null;

  let path = payment.proof_path;
  try {
    if (file) path = await uploadProof("booking", payment.id, file);
  } catch (error) {
    return fail(formData, error instanceof Error ? error.message : "Envoi du justificatif impossible.");
  }

  const mismatch = !sameAmount(claimed, payment.expected_tnd);
  const { error } = await getSupabaseAdmin().from("payments").update({
    proof_path: path, proof_uploaded_at: new Date().toISOString(), amount_tnd: claimed, claimed_reference: claimedRef,
    review_status: mismatch ? "mismatch" : "pending", status: "submitted", reconciled_at: null,
    issue_note: mismatch ? `Montant déclaré ${tnd(claimed)} différent du montant attendu ${tnd(payment.expected_tnd)}.` : null,
  } as never).eq("id", payment.id);
  if (error) return fail(formData, `Enregistrement impossible : ${error.message}`);

  await logFinanceEvent("booking_payment", payment.id, payment.proof_path ? "Justificatif remplacé" : "Justificatif ajouté", `Déclaration ${tnd(claimed)}${claimedRef ? ` · ${claimedRef}` : ""}`, staff);
  back(formData, payment.id, "proof");
}

// Contrôle indépendant : source, montant réellement reçu, date, référence bancaire et méthode.
export async function verifyPaymentAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("payments.approve", "booking-payments");
  const payment = await load(text(formData, "id"));
  if (!payment) return fail(formData, MISSING);
  if (payment.review_status === "refunded" || payment.review_status === "cancelled") return fail(formData, "Écriture clôturée.");
  if (payment.review_status === "verified") return fail(formData, "Paiement déjà confirmé. Toute correction relève de la procédure financière dédiée.");

  const source = text(formData, "source");
  const amount = Number(text(formData, "amount").replace(",", "."));
  const date = text(formData, "transaction_date");
  const reference = text(formData, "bank_reference").slice(0, 60);
  const method = text(formData, "method");
  const note = text(formData, "note").slice(0, 500);
  const today = todayInTunis();

  if (!source || !Number.isFinite(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || reference.length < 4 || !(VERIFY_METHODS as readonly string[]).includes(method)) {
    return fail(formData, "Complétez la source, le montant, la date, la référence et la méthode.");
  }
  if (formData.get("confirm") !== "1") return fail(formData, "Confirmez la vérification dans une source indépendante avant de continuer.");
  if (source === "declaration") return fail(formData, "La simple déclaration du propriétaire ne permet pas de confirmer le paiement. Consultez une preuve bancaire indépendante.");
  if (payment.recipient === "landlord" && source !== "landlord" && source !== "cash") {
    return fail(formData, "Ce paiement est destiné au propriétaire : vérifiez le mouvement sur son relevé bancaire. Ne l'enregistrez pas comme reçu par AlmaDwell.");
  }
  if (payment.recipient === "nestora" && source === "landlord") return fail(formData, "Ce paiement est attendu par AlmaDwell : contrôlez son relevé ou son prestataire.");
  if (date > today) return fail(formData, "Date future interdite.");
  if ((source === "cash") !== (method === "Espèces enregistrées")) return fail(formData, "Vérifiez la méthode et la source de caisse.");

  const admin = getSupabaseAdmin();
  // Global duplicate check: the same bank reference cannot confirm two receipts.
  const owner = await referenceOwner(reference, { kind: "booking_payment", id: payment.id });
  if (owner) {
    let issue = "Référence déjà confirmée dans le registre financier.";
    if (owner.entity_kind === "booking_payment") {
      const { data } = await admin.from("payments").select("reference").eq("id", owner.entity_id).maybeSingle();
      const other = (data as { reference: string } | null)?.reference;
      if (other) issue = `Référence ${reference} déjà rapprochée au paiement ${other}. Aucune réception supplémentaire enregistrée.`;
    }
    await admin.from("payments").update({ review_status: "duplicate", issue_note: issue } as never).eq("id", payment.id);
    await logFinanceEvent("booking_payment", payment.id, "Doublon détecté", issue, staff);
    back(formData, payment.id, "duplicate");
  }

  if (!(await claimReference(reference, "booking_payment", payment.id, staff))) {
    return fail(formData, "Référence en double : elle vient d’être utilisée sur une autre écriture.");
  }
  await releaseReferences("booking_payment", payment.id, reference);

  const matches = sameAmount(amount, payment.expected_tnd);
  const now = new Date().toISOString();
  const { error } = await admin.from("payments").update({
    bank_reference: reference, transaction_date: date, method, verification_source: STORED_SOURCE[source] ?? source,
    verified_by: staff.userId, verifier_name: staff.fullName, verified_amount_tnd: amount,
    review_status: matches ? "verified" : "mismatch",
    status: matches ? "reconciled" : "submitted",
    reconciled_at: matches ? now : null,
    issue_note: matches ? null : `Montant réellement constaté (${tnd(amount)}) différent de l'échéance (${tnd(payment.expected_tnd)}). ${note}`.trim(),
  } as never).eq("id", payment.id);
  if (error) return fail(formData, `Enregistrement impossible : ${error.message}`);

  await logFinanceEvent("booking_payment", payment.id, matches ? "Paiement confirmé" : "Écart enregistré",
    `${tnd(amount)} · ${reference} · ${method} · ${STORED_SOURCE[source] ?? source}${note ? ` · ${note}` : ""}`, staff);
  back(formData, payment.id, matches ? "verified" : "mismatch");
}

// Anomalie : « Contesté » (reste à traiter) ou « Échoué » (le paiement est refusé, l'étudiant est prévenu).
export async function reportAnomalyAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("payments.approve", "booking-payments");
  const payment = await load(text(formData, "id"));
  if (!payment) return fail(formData, MISSING);
  if (LOCKED_BOOKING.includes(payment.review_status)) return fail(formData, "Écriture verrouillée.");
  const kind = text(formData, "kind") === "failed" ? "failed" : "issue";
  const note = text(formData, "note").slice(0, 500);
  if (note.length < 8) return fail(formData, "Indiquez un motif suffisamment précis (8 caractères minimum).", { note: "8 caractères minimum." });

  const { error } = await getSupabaseAdmin().from("payments").update({
    review_status: kind, issue_note: note, status: kind === "failed" ? "rejected" : "submitted", reconciled_at: null,
  } as never).eq("id", payment.id);
  if (error) return fail(formData, `Enregistrement impossible : ${error.message}`);
  await logFinanceEvent("booking_payment", payment.id, kind === "failed" ? "Paiement échoué" : "Anomalie signalée", note, staff);
  back(formData, payment.id, "anomaly");
}

// « Valider la réservation transmise » : paiement de réservation rapproché → dossier « Contrat en préparation »
// (staff_validate_reservation, migration 202612080021). L'étudiant le voit dans Mes visites et Emménagement.
export async function validateReservationAction(formData: FormData): Promise<void> {
  const staff = await requirePermission("payments.approve", "booking-payments");
  const paymentId = text(formData, "id");
  const caseId = text(formData, "case_id");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_validate_reservation", { p_case: caseId } as never);
  if (error) {
    const message = error.code === "PGRST202" || error.code === "42883"
      ? "Fonction indisponible : applique la migration 202612080021_visit_alternatives_reservation.sql."
      : error.code === "42501" ? "Tu n’as pas le droit de valider cette réservation." : error.message;
    const target = text(formData, "return_to");
    const url = new URL(target.startsWith("/booking-payments") ? target : "/booking-payments", "http://local");
    url.searchParams.set("id", paymentId);
    url.searchParams.set("error", message);
    redirect(`${url.pathname}${url.search}`);
  }
  await logFinanceEvent("booking_payment", paymentId, "Réservation validée", "Dossier passé en « Contrat en préparation »", staff);
  await audit("reservation_validated", staff.userId, "booking-payments", { payment_id: paymentId, case_id: caseId });
  revalidatePath("/student-contracts");
  back(formData, paymentId, "reservation_validated");
}
