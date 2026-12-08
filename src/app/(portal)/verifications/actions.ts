"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formValues, type ActionState } from "@/lib/forms";

// Accept or refuse a document. A refusal needs a reason: the database sends it to the student
// as a notification (« Vérification refusée »), and the student can send a new document.
export async function reviewVerificationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("verifications.manage", "verifications");
  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "") === "rejected" ? "rejected" : "approved";
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (decision === "rejected" && note.length < 8) {
    return { error: "Indiquez le motif du refus : il est envoyé à l’étudiant.", fieldErrors: { note: "8 caractères minimum." }, values: formValues(formData) };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_review_verification", { p_id: id, p_decision: decision, p_note: note || null } as never);
  if (error) {
    const message = error.code === "42501" ? "Action refusée : permission verifications.manage requise."
      : error.code === "PGRST202" ? "Fonction indisponible : applique la migration 202611250003_student_verifications.sql."
        : error.message;
    return { error: message, values: formValues(formData) };
  }

  await audit(decision === "approved" ? "verification_approved" : "verification_rejected", staff.userId, "verifications", { id, note: note || null });
  const target = String(formData.get("return_to") ?? "");
  const url = new URL(target.startsWith("/verifications") ? target : "/verifications", "http://local");
  url.searchParams.set("saved", decision === "approved" ? "verification_approved" : "verification_rejected");
  revalidatePath("/", "layout");
  redirect(`${url.pathname}${url.search}`);
}

function rpcError(error: { code?: string; message: string }) {
  return error.code === "42501" ? "Action refusée : permission verifications.manage requise."
    : error.code === "PGRST202" ? "Fonction indisponible : applique la migration 202612080050_profile_v4_account.sql."
      : error.message;
}

function back(formData: FormData, saved: string, fallback = "/verifications") {
  const target = String(formData.get("return_to") ?? "");
  const url = new URL(target.startsWith("/verifications") || target.startsWith("/students/") ? target : fallback, "http://local");
  url.searchParams.set("saved", saved);
  revalidatePath("/", "layout");
  redirect(`${url.pathname}${url.search}`);
}

// « Demander une correction » on a document already accepted: back to « refusé » with the reason.
export async function requestCorrectionAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("verifications.manage", "verifications");
  const id = String(formData.get("id") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (note.length < 8) {
    return { error: "Indiquez ce qui doit être corrigé : le message est envoyé à l’étudiant.", fieldErrors: { note: "8 caractères minimum." }, values: formValues(formData) };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_request_verification_correction", { p_id: id, p_note: note } as never);
  if (error) return { error: rpcError(error), values: formValues(formData) };
  await audit("verification_correction_requested", staff.userId, "verifications", { id, note });
  back(formData, "verification_correction");
}

// Name change asked by a student whose identity is sent or verified.
export async function reviewNameChangeAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("verifications.manage", "verifications");
  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "") === "rejected" ? "rejected" : "approved";
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  if (decision === "rejected" && note.length < 8) {
    return { error: "Indiquez le motif du refus : il est envoyé à l’étudiant.", fieldErrors: { note: "8 caractères minimum." }, values: formValues(formData) };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_review_name_change", { p_id: id, p_decision: decision, p_note: note || null } as never);
  if (error) return { error: rpcError(error), values: formValues(formData) };
  await audit(decision === "approved" ? "name_change_approved" : "name_change_rejected", staff.userId, "verifications", { id, note: note || null });
  back(formData, decision === "approved" ? "name_change_approved" : "name_change_rejected");
}

// « Valider les soumissions » of one student: every waiting document + the waiting name change.
export async function approveStudentSubmissionsAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("verifications.manage", "verifications");
  const userId = String(formData.get("user_id") ?? "");
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_approve_student_submissions", { p_user: userId, p_note: note || null } as never);
  if (error) return { error: rpcError(error), values: formValues(formData) };
  await audit("student_submissions_approved", staff.userId, "verifications", { user_id: userId, note: note || null });
  back(formData, "submissions_approved");
}
