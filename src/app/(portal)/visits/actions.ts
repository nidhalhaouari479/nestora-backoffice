"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { PROOFS_BUCKET, proofFile, uploadProof, validateProof } from "@/lib/finance";

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function back(formData: FormData, query: string) {
  const filter = text(formData, "filter") || "pending";
  redirect(`/visits?filter=${encodeURIComponent(filter)}&${query}`);
}

// The admin keeps one of the dates proposed by the student; the database checks it is one of them.
export async function confirmVisitAction(formData: FormData) {
  const staff = await requirePermission("visits.view", "visits");
  const id = text(formData, "id");
  const date = text(formData, "date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) back(formData, `error=${encodeURIComponent("Choisis la date finale parmi les propositions.")}&visit=${id}`);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_confirm_visit", { p_id: id, p_date: date } as never);
  if (error) back(formData, `error=${encodeURIComponent(error.code === "42501" ? "Tu n’as pas le droit de confirmer cette visite." : error.message)}&visit=${id}`);

  await audit("visit_confirmed", staff.userId, "visits", { visit_id: id, date });
  revalidatePath("/visits");
  back(formData, "saved=confirmed");
}

export type VisitActionResult = { ok: true; message: string } | { ok: false; error: string };

const missing = (code?: string) => code === "PGRST202" || code === "42883";

// Cancels a visit with a reason shown to the student (migration 202612080021). Without the migration,
// falls back to the plain cancellation when no reason is needed by the database.
export async function cancelVisitAction(formData: FormData): Promise<VisitActionResult> {
  const staff = await requirePermission("visits.view", "visits");
  const id = text(formData, "id");
  const reason = text(formData, "reason");
  if (reason.length < 3) return { ok: false, error: "Indique le motif de l’annulation : il sera affiché à l’étudiant." };
  if (reason.length > 300) return { ok: false, error: "Le motif est trop long (300 caractères maximum)." };

  const supabase = await createSupabaseServerClient();
  let { error } = await supabase.rpc("staff_cancel_visit_reason", { p_id: id, p_reason: reason } as never);
  if (error && missing(error.code)) ({ error } = await supabase.rpc("staff_cancel_visit", { p_id: id } as never));
  if (error) return { ok: false, error: error.code === "42501" ? "Tu n’as pas le droit d’annuler cette visite." : error.message };

  await audit("visit_cancelled", staff.userId, "visits", { visit_id: id, reason });
  revalidatePath("/visits");
  revalidatePath("/planning");
  return { ok: true, message: "Visite annulée. L’étudiant voit le motif dans Mes visites." };
}

// Proposes two other one-hour slots (free in the AlmaDwell and client calendars); the student picks one in the app.
export async function proposeVisitAlternativesAction(formData: FormData): Promise<VisitActionResult> {
  const staff = await requirePermission("visits.view", "visits");
  const id = text(formData, "id");
  const slots = [1, 2].map((index) => ({ date: text(formData, `date${index}`), hour: Number(formData.get(`hour${index}`)) }));
  if (slots.some((slot) => !/^\d{4}-\d{2}-\d{2}$/.test(slot.date) || !Number.isInteger(slot.hour))) {
    return { ok: false, error: "Choisis la date et l’heure des deux créneaux." };
  }
  if (slots[0].date === slots[1].date && slots[0].hour === slots[1].hour) return { ok: false, error: "Les deux créneaux doivent être différents." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_propose_visit_alternatives", { p_id: id, p_slots: slots } as never);
  if (error) {
    if (missing(error.code)) return { ok: false, error: "Fonction indisponible : applique les migrations 202612080020 et 202612080021." };
    return { ok: false, error: error.code === "42501" ? "Tu n’as pas le droit de modifier cette visite." : error.message };
  }

  await audit("visit_alternatives_proposed", staff.userId, "visits", { visit_id: id, slots });
  revalidatePath("/visits");
  return { ok: true, message: "Deux créneaux proposés : l’étudiant choisit dans Mes visites, la visite sera alors confirmée." };
}

// The student came to the appointment: the visit counts in their 3 free visits (unless they rent the house).
export async function completeVisitAction(formData: FormData) {
  const staff = await requirePermission("visits.view", "visits");
  const id = text(formData, "id");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_complete_visit", { p_id: id } as never);
  if (error) back(formData, `error=${encodeURIComponent(error.code === "42501" ? "Tu n’as pas le droit de modifier cette visite." : error.message)}&visit=${id}`);

  await audit("visit_completed", staff.userId, "visits", { visit_id: id });
  revalidatePath("/visits");
  back(formData, "saved=completed");
}

// Chooser (proposal or another one-hour slot). Returns a result instead of redirecting.
export async function chooseVisitSlotAction(formData: FormData): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const staff = await requirePermission("visits.view", "visits");
  const id = text(formData, "id");
  const date = text(formData, "date");
  const hour = Number(formData.get("hour"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(hour)) return { ok: false, error: "Choisis une date et une heure." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_confirm_visit_at", { p_id: id, p_date: date, p_hour: hour } as never);
  if (error) return { ok: false, error: error.code === "42501" ? "Tu n’as pas le droit de confirmer cette visite." : error.message };

  await audit("visit_confirmed", staff.userId, "visits", { visit_id: id, date, hour });
  revalidatePath("/visits");
  revalidatePath("/planning");
  return { ok: true, message: "Visite confirmée. Elle apparaît en vert dans les calendriers." };
}

export type VisitOutcomeResult = { ok: true; message: string } | { ok: false; error: string; field?: "amount" | "file" | "note" };

const OUTCOMES = ["declined", "thinking", "booked"] as const;

// "Visite effectuée" popup: the student eliminates the house, takes time to think, or confirms the rental
// (booking amount and receipt required). Note optional in all three cases.
export async function completeVisitOutcomeAction(formData: FormData): Promise<VisitOutcomeResult> {
  const staff = await requirePermission("visits.view", "visits");
  const id = text(formData, "id");
  const outcome = text(formData, "outcome") as (typeof OUTCOMES)[number];
  const note = text(formData, "note");
  if (!OUTCOMES.includes(outcome)) return { ok: false, error: "Choisis le résultat de la visite." };
  if (note.length > 1000) return { ok: false, error: "La note est trop longue (1 000 caractères maximum).", field: "note" };

  let amount: number | null = null;
  let proofPath: string | null = null;
  if (outcome === "booked") {
    amount = Number(text(formData, "amount").replace(",", "."));
    if (!Number.isInteger(amount) || amount <= 0) return { ok: false, error: "Indique le montant de la réservation (nombre entier de TND).", field: "amount" };
    const file = proofFile(formData, "receipt");
    if (!file) return { ok: false, error: "Joins le reçu de la réservation (PDF, JPG, PNG ou WebP).", field: "file" };
    const fileError = validateProof(file);
    if (fileError) return { ok: false, error: fileError, field: "file" };
    try {
      proofPath = await uploadProof("booking", id, file);
    } catch (uploadError) {
      return { ok: false, error: uploadError instanceof Error ? uploadError.message : "Envoi du reçu impossible.", field: "file" };
    }
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("staff_complete_visit_outcome", {
    p_id: id, p_outcome: outcome, p_note: note || null, p_amount: amount, p_proof_path: proofPath,
  } as never);
  if (error) {
    if (proofPath) await getSupabaseAdmin().storage.from(PROOFS_BUCKET).remove([proofPath]);
    if (error.code === "PGRST202" || error.code === "42883") return { ok: false, error: "Fonction indisponible : applique la migration 202612070003_visit_outcome.sql." };
    return { ok: false, error: error.code === "42501" ? "Tu n’as pas le droit de modifier cette visite." : error.message };
  }

  const result = data as { case_reference?: string | null; payment_reference?: string | null } | null;
  await audit("visit_completed", staff.userId, "visits", { visit_id: id, outcome, amount, case: result?.case_reference ?? null });
  revalidatePath("/visits");
  if (outcome === "booked") {
    revalidatePath("/booking-payments");
    revalidatePath("/student-contracts");
    return { ok: true, message: `Location confirmée : dossier ${result?.case_reference ?? ""} et paiement ${result?.payment_reference ?? ""} créés (à vérifier dans Paiements de réservation).` };
  }
  return { ok: true, message: outcome === "declined" ? "Visite effectuée : l’étudiant ne souhaite pas louer cette maison." : "Visite effectuée : l’étudiant réfléchit. Tu pourras mettre à jour le résultat." };
}
