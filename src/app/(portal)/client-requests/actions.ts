"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { formValues, type ActionState } from "@/lib/forms";
import { REPLY_LIMITS } from "@/lib/client-requests-shared";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const MIGRATION = "Retours indisponibles : applique la migration 202612140002_client_request_replies.sql.";

function refresh() {
  revalidatePath("/client-requests");
  revalidatePath("/client", "layout"); // the client sees the reply in « Mes demandes »
}

// Marquer traitée (reply optional) / Rejeter (reason required). The reply is shown to the client.
export async function answerClientRequestAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("properties.manage", "client-requests");
  const id = String(formData.get("id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const reply = String(formData.get("reply") ?? "").trim();
  const fail = (error: string, field?: string): ActionState => ({ error, fieldErrors: field ? { reply: field } : undefined, values: formValues(formData) });

  if (decision !== "done" && decision !== "rejected") return fail("Décision inconnue.");
  if (decision === "rejected" && reply.length < REPLY_LIMITS.rejectMin) {
    return fail("Le motif du refus est obligatoire.", `Explique au client pourquoi (${REPLY_LIMITS.rejectMin} caractères minimum).`);
  }
  if (reply.length > REPLY_LIMITS.max) return fail("Réponse trop longue.", `${REPLY_LIMITS.max} caractères maximum.`);

  const supabase = await createSupabaseServerClient();
  const handled = { status: decision, handled_by: staff.userId, handled_at: new Date().toISOString() };
  let { data, error } = await supabase.from("listing_change_requests")
    .update({ ...handled, reply: reply || null, client_seen_at: null } as never).eq("id", id).select("id");
  if ((error?.code === "42703" || error?.code === "PGRST204") && decision === "done" && !reply) {
    // Before migration 202612140002: a plain « Traitée » still works.
    ({ data, error } = await supabase.from("listing_change_requests").update(handled as never).eq("id", id).select("id"));
  }
  if (error) return fail(error.code === "42703" || error.code === "PGRST204" || error.code === "23514" ? MIGRATION : "Mise à jour impossible. Réessaie dans un instant.");
  if (!data?.length) return fail("Mise à jour impossible. Vérifie tes droits et réessaie.");

  await audit("client_request_handled", staff.userId, "client-requests", { id, decision });
  refresh();
  return {};
}

// Rouvrir: back to « À traiter », the previous reply is removed.
export async function reopenClientRequestAction(id: string): Promise<{ error?: string }> {
  const staff = await requirePermission("properties.manage", "client-requests");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("listing_change_requests")
    .update({ status: "open", reply: null, handled_by: null, handled_at: null, client_seen_at: null } as never)
    .eq("id", id).select("id");
  if (error?.code === "42703" || error?.code === "PGRST204") {
    // Before migration 202612140002: no reply columns, plain reopen.
    const retry = await supabase.from("listing_change_requests").update({ status: "open", handled_by: null, handled_at: null } as never).eq("id", id).select("id");
    if (retry.error || !retry.data?.length) return { error: "Mise à jour impossible. Vérifie tes droits et réessaie." };
  } else if (error || !data?.length) {
    return { error: "Mise à jour impossible. Vérifie tes droits et réessaie." };
  }
  await audit("client_request_handled", staff.userId, "client-requests", { id, decision: "reopen" });
  refresh();
  return {};
}
