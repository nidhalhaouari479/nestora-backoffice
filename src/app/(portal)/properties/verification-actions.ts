"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { formValues, type ActionState } from "@/lib/forms";
import { EXTRA_INFO_LIMITS, type ExtraInfo } from "@/lib/listing-review-shared";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Verification page of a house (maquette « Feature 02 »). The listings table has no write policy for the
// team: every change goes through the staff_listing_* functions (migration 202612120005), which check
// properties.manage and log the decision in listing_verification_events.

type PgError = { code?: string; message: string };

function message(error: PgError, migration = "202612120005_listing_review.sql") {
  if (error.code === "23514" || error.code === "P0002") return error.message; // French messages raised by the functions
  if (error.code === "42501") return "Tu n’as pas le droit de vérifier les maisons (permission properties.manage).";
  if (error.code === "PGRST202" || error.code === "42883") return `Fonction indisponible : applique la migration ${migration}.`;
  return `Enregistrement impossible (${error.code ?? "erreur"} : ${error.message}).`;
}

function refresh(id: string) {
  revalidatePath(`/properties/${id}/verification`);
  revalidatePath("/properties");
}

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

// Same rule as the maquette: a reason of at least 10 characters.
function shortReason(formData: FormData, key: string): ActionState | null {
  return text(formData, key).length < 10
    ? { error: "Le motif est trop court.", fieldErrors: { [key]: "Saisis un motif précis de 10 caractères minimum." }, values: formValues(formData) }
    : null;
}

export async function setReviewCheckAction(id: string, key: string, value: boolean): Promise<{ error?: string }> {
  await requirePermission("properties.manage", "properties");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_listing_set_check", { p_id: id, p_key: key, p_value: value } as never);
  if (error) return { error: message(error) };
  refresh(id);
  return {};
}

export async function saveInspectionAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("properties.manage", "properties");
  const id = text(formData, "id");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_listing_save_inspection", {
    p_id: id, p_by: text(formData, "inspection_by"), p_date: text(formData, "inspection_date") || null, p_notes: text(formData, "inspection_notes"),
  } as never);
  if (error) return { error: message(error), values: formValues(formData) };
  refresh(id);
  return {};
}

// Informations complémentaires: free « clé / valeur » lines (inputs named label[] / value[], in order).
// Same rules as public.staff_listing_set_extra_info; checked here first to keep the typed rows on error.
export async function saveExtraInfoAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("properties.manage", "properties");
  const id = text(formData, "id");
  const labels = formData.getAll("label").map((entry) => String(entry).trim());
  const values = formData.getAll("value").map((entry) => String(entry).trim());
  const items: ExtraInfo[] = labels.map((label, index) => ({ label, value: values[index] ?? "" })).filter((row) => row.label || row.value);
  const fail = (error: string): ActionState => ({ error, values: formValues(formData) });

  if (items.length > EXTRA_INFO_LIMITS.rows) return fail(`${EXTRA_INFO_LIMITS.rows} lignes maximum.`);
  if (items.some((row) => !row.label || !row.value)) return fail("Chaque ligne doit avoir une clé et une valeur.");
  if (items.some((row) => row.label.length > EXTRA_INFO_LIMITS.label || row.value.length > EXTRA_INFO_LIMITS.value)) {
    return fail(`Clé : ${EXTRA_INFO_LIMITS.label} caractères maximum · valeur : ${EXTRA_INFO_LIMITS.value} caractères maximum.`);
  }
  if (new Set(items.map((row) => row.label.toLowerCase())).size !== items.length) return fail("Une même clé apparaît deux fois.");

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_listing_set_extra_info", { p_id: id, p_items: items } as never);
  if (error) return fail(message(error, "202612140001_listing_extra_info.sql"));
  await audit("listing_extra_info_changed", staff.userId, "properties", { id, rows: items.length });
  refresh(id);
  return {};
}

// decision: approve | clarify | reject | reopen
export async function reviewListingAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("properties.manage", "properties");
  const id = text(formData, "id");
  const decision = text(formData, "decision");
  if (decision === "clarify" || decision === "reject") {
    const invalid = shortReason(formData, "note");
    if (invalid) return invalid;
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_listing_review", { p_id: id, p_decision: decision, p_note: text(formData, "note") || null } as never);
  if (error) return { error: message(error), values: formValues(formData) };
  await audit("listing_verification_changed", staff.userId, "properties", { id, decision });
  refresh(id);
  return {};
}

// publish = "1" → Publier (3 conditions checked by the database) ; "0" → Dépublier (reason required).
export async function publishListingAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("properties.manage", "properties");
  const id = text(formData, "id");
  const publish = text(formData, "publish") === "1";
  if (!publish) {
    const invalid = shortReason(formData, "reason");
    if (invalid) return invalid;
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("staff_listing_publish", { p_id: id, p_publish: publish, p_reason: text(formData, "reason") || null } as never);
  if (error) return { error: message(error), values: formValues(formData) };
  await audit(publish ? "listing_published" : "listing_unpublished", staff.userId, "properties", { id });
  refresh(id);
  return {};
}
