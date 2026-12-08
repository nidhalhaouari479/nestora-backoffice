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

export async function cancelVisitAction(formData: FormData) {
  const staff = await requirePermission("visits.view", "visits");
  const id = text(formData, "id");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_cancel_visit", { p_id: id } as never);
  if (error) back(formData, `error=${encodeURIComponent(error.code === "42501" ? "Tu n’as pas le droit d’annuler cette visite." : error.message)}&visit=${id}`);

  await audit("visit_cancelled", staff.userId, "visits", { visit_id: id });
  revalidatePath("/visits");
  back(formData, "saved=cancelled");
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
// (booking amount required, receipt optional). Note optional in all three cases.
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
    if (file) {
      const fileError = validateProof(file);
      if (fileError) return { ok: false, error: fileError, field: "file" };
      try {
        proofPath = await uploadProof("booking", id, file);
      } catch (uploadError) {
        return { ok: false, error: uploadError instanceof Error ? uploadError.message : "Envoi du reçu impossible.", field: "file" };
      }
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
