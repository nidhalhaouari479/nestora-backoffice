"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { formValues, type ActionState } from "@/lib/forms";

// Annulation administrative d'une option 24 h : motif obligatoire, sans pénalité pour l'étudiant.
export async function cancelHoldAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("holds.manage", "holds");
  const id = String(formData.get("id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 500);
  if (reason.length < 8) return { error: "Indiquez un motif précis (8 caractères minimum).", fieldErrors: { reason: "8 caractères minimum." }, values: formValues(formData) };

  const admin = getSupabaseAdmin();
  const { data } = await admin.from("holds").select("id, listing_id, status, expires_at").eq("id", id).maybeSingle();
  const hold = data as { id: string; listing_id: string; status: string; expires_at: string } | null;
  if (!hold || hold.status !== "active" || new Date(hold.expires_at).getTime() <= Date.now()) {
    return { error: "Cette option n’est plus active : aucune action n’est possible.", values: formValues(formData) };
  }
  const { error } = await admin.from("holds").update({
    status: "released", closed_at: new Date().toISOString(), closed_reason: "admin_cancelled", closed_note: reason, closed_by: staff.userId, closed_by_name: staff.fullName,
  } as never).eq("id", hold.id).eq("status", "active");
  if (error) return { error: `Annulation impossible : ${error.message}. Vérifie que la migration 202611240003_holds_admin.sql est appliquée.`, values: formValues(formData) };
  await admin.rpc("holds_settle");

  const target = String(formData.get("return_to") ?? "");
  const url = new URL(target.startsWith("/holds") ? target : "/holds", "http://local");
  url.searchParams.set("id", hold.id);
  url.searchParams.set("saved", "hold_cancelled");
  revalidatePath("/", "layout");
  redirect(`${url.pathname}${url.search}`);
}
