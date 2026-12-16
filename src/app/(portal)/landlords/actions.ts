"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { formValues, type ActionState } from "@/lib/forms";

// Values sent back to the form after an error, without the password.
function keptValues(formData: FormData) {
  const values = formValues(formData);
  delete values.portal_password;
  return values;
}

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

export async function saveLandlordAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlords.manage", "landlords");
  const id = text(formData, "id");
  const values = {
    full_name: text(formData, "full_name"),
    company_name: text(formData, "company_name") || null,
    phone: text(formData, "phone"),
    email: text(formData, "email").toLowerCase() || null,
    national_id: text(formData, "national_id") || null,
    tax_id: text(formData, "tax_id").toUpperCase().replace(/\s+/g, "") || null,
    address: text(formData, "address") || null,
    notes: text(formData, "notes"),
    is_active: formData.get("is_active") === "on",
    management_mode: text(formData, "management_mode") === "direct" ? "direct" : "delegated",
    bank_name: text(formData, "bank_name") || null,
    rib: text(formData, "rib").replace(/\s+/g, " ") || null,
  };

  const password = String(formData.get("portal_password") ?? "");

  const fieldErrors: Record<string, string> = {};
  if (values.full_name.length < 2) fieldErrors.full_name = "Nom complet obligatoire.";
  if (values.phone.replace(/\D/g, "").length < 8) fieldErrors.phone = "Numéro de téléphone invalide (8 chiffres minimum).";
  if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) fieldErrors.email = "Adresse email invalide.";
  if (values.tax_id && !/^[A-Z0-9/.-]{4,30}$/.test(values.tax_id)) fieldErrors.tax_id = "Matricule fiscal invalide (lettres, chiffres et /, 30 caractères maximum).";
  if (values.rib && (!/^[\d ]+$/.test(values.rib) || values.rib.replace(/\D/g, "").length !== 20)) fieldErrors.rib = "Le RIB tunisien compte 20 chiffres.";
  if (values.management_mode === "delegated") {
    if (!values.rib) fieldErrors.rib = "Obligatoire en mandat complet : AlmaDwell y verse les loyers.";
    if (!values.bank_name) fieldErrors.bank_name = "Obligatoire en mandat complet.";
  }
  if (password && password.length < 8) fieldErrors.portal_password = "8 caractères minimum.";
  if (password && !values.email) fieldErrors.email = "L’e-mail est obligatoire pour l’accès au portail client.";
  if (Object.keys(fieldErrors).length) return { error: "Corrige les champs signalés.", fieldErrors, values: keptValues(formData) };

  const supabase = await createSupabaseServerClient();
  const query = id
    ? supabase.from("landlords").update(values as never).eq("id", id).select("id").single()
    : supabase.from("landlords").insert({ ...values, created_by: staff.userId } as never).select("id").single();
  const { data, error } = await query;
  if (error || !data) return { error: "Enregistrement impossible. Vérifie tes droits et réessaie.", values: keptValues(formData) };

  const savedId = (data as { id: string }).id;

  const portal = await syncPortalAccount(savedId, values.email, password, values.full_name);
  if (portal.error) return { error: `Client enregistré, mais l’accès au portail n’a pas pu être mis à jour : ${portal.error}`, fieldErrors: portal.field ? { [portal.field]: portal.error } : undefined, values: keptValues(formData) };
  await audit(id ? "landlord_updated" : "landlord_created", staff.userId, "landlords", { landlord_id: savedId });
  revalidatePath("/landlords");
  redirect(id ? `/landlords/${savedId}?saved=updated` : "/landlords?saved=created");
}

// Client portal account: e-mail + password chosen by the team (no e-mailed code).
// Creates the Auth account the first time a password is set, then keeps its e-mail in sync.
async function syncPortalAccount(landlordId: string, email: string | null, password: string, fullName: string): Promise<{ error?: string; field?: string }> {
  const admin = getSupabaseAdmin();
  const { data } = await admin.from("landlords").select("user_id").eq("id", landlordId).single();
  const userId = (data as { user_id: string | null } | null)?.user_id ?? null;

  if (!userId) {
    if (!password || !email) return {};
    // Never take over an existing student or staff account that already uses this e-mail.
    const { data: existing } = await admin.rpc("auth_user_id_by_email", { p_email: email } as never);
    if (typeof existing === "string") return { error: "Cet e-mail est déjà utilisé par un autre compte AlmaDwell.", field: "email" };
    const { data: created, error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true,
      app_metadata: { account_type: "landlord" }, user_metadata: { full_name: fullName },
    });
    if (error || !created.user) return { error: error?.code === "weak_password" ? "Mot de passe trop faible." : "Création du compte impossible.", field: "portal_password" };
    const { error: linkError } = await admin.from("landlords").update({ user_id: created.user.id } as never).eq("id", landlordId);
    return linkError ? { error: "Liaison du compte impossible." } : {};
  }

  const changes: { email?: string; password?: string; email_confirm?: boolean } = {};
  if (password) changes.password = password;
  if (email) {
    const { data: current } = await admin.auth.admin.getUserById(userId);
    if (current.user && current.user.email?.toLowerCase() !== email) { changes.email = email; changes.email_confirm = true; }
  }
  if (Object.keys(changes).length === 0) return {};
  const { error } = await admin.auth.admin.updateUserById(userId, changes);
  if (!error) return {};
  if (error.code === "email_exists") return { error: "Cet e-mail est déjà utilisé par un autre compte AlmaDwell.", field: "email" };
  return { error: error.code === "weak_password" ? "Mot de passe trop faible." : "Mise à jour du compte impossible.", field: changes.password ? "portal_password" : "email" };
}

// ---------------------------------------------------------------------------
// Client list: state changed in place (no form).
// ---------------------------------------------------------------------------
type QuickResult = { error?: string };

const VERIFICATION_STATES = ["approved", "pending", "rejected"] as const;

// Actif ↔ Inactif.
export async function toggleLandlordActiveAction(id: string): Promise<QuickResult> {
  const staff = await requirePermission("landlords.manage", "landlords");
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("landlords").select("is_active").eq("id", id).maybeSingle();
  const row = data as { is_active: boolean } | null;
  if (!row) return { error: "Client introuvable." };
  const next = !row.is_active;
  const { error } = await supabase.from("landlords").update({ is_active: next } as never).eq("id", id);
  if (error) return { error: "Changement impossible. Vérifie tes droits et réessaie." };
  await audit("landlord_status_changed", staff.userId, "landlords", { id, is_active: next });
  revalidatePath("/landlords");
  return {};
}

// Verification state picked in the list's select (Approuvé / À vérifier / Refusé).
export async function setLandlordVerificationAction(id: string, next: string): Promise<QuickResult> {
  const staff = await requirePermission("landlords.manage", "landlords");
  if (!(VERIFICATION_STATES as readonly string[]).includes(next)) return { error: "État de vérification inconnu." };
  const supabase = await createSupabaseServerClient();
  const { data, error: readError } = await supabase.from("landlords").select("verification_status").eq("id", id).maybeSingle();
  if (readError) return { error: "Vérification indisponible : applique la migration 202611250008_landlord_verification.sql." };
  const current = (data as { verification_status?: string } | null)?.verification_status;
  if (!current) return { error: "Client introuvable." };
  if (current === next) return {};
  const { error } = await supabase.from("landlords")
    .update({ verification_status: next, verification_updated_at: new Date().toISOString(), verification_updated_by: staff.userId } as never).eq("id", id);
  if (error) return { error: "Changement impossible. Vérifie tes droits et réessaie." };
  await audit("landlord_verification_changed", staff.userId, "landlords", { id, from: current, to: next });
  revalidatePath("/landlords");
  return {};
}
