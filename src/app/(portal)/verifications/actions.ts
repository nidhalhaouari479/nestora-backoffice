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
