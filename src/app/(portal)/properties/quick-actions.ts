"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { featureKind, slugify } from "@/lib/catalog";
import type { Feature, Landlord, LandlordMode } from "@/lib/catalog-shared";
import { FEATURE_ICONS } from "@/components/admin/FeatureIcon";

// Creation from a popup on the house form: the new item comes back to the form, no page reload.

export type QuickResult<T> = { ok: true; item: T } | { ok: false; error: string; fieldErrors?: Record<string, string> };
export type QuickLandlord = Pick<Landlord, "id" | "full_name" | "reference" | "phone" | "is_active">;

export async function quickCreateLandlordAction(input: {
  full_name: string; phone: string; email: string; management_mode: LandlordMode; bank_name: string; rib: string;
}): Promise<QuickResult<QuickLandlord>> {
  const staff = await requirePermission("landlords.manage", "landlords");
  const values = {
    full_name: input.full_name.trim(),
    phone: input.phone.trim(),
    email: input.email.trim().toLowerCase() || null,
    management_mode: input.management_mode === "direct" ? "direct" : "delegated",
    bank_name: input.bank_name.trim() || null,
    rib: input.rib.trim().replace(/\s+/g, " ") || null,
    is_active: true,
  };

  const fieldErrors: Record<string, string> = {};
  if (values.full_name.length < 2) fieldErrors.full_name = "Nom complet obligatoire.";
  if (values.phone.replace(/\D/g, "").length < 8) fieldErrors.phone = "Numéro invalide (8 chiffres minimum).";
  if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) fieldErrors.email = "Adresse email invalide.";
  if (values.rib && (!/^[\d ]+$/.test(values.rib) || values.rib.replace(/\D/g, "").length !== 20)) fieldErrors.rib = "Le RIB tunisien compte 20 chiffres.";
  if (values.management_mode === "delegated") {
    if (!values.rib) fieldErrors.rib = "Obligatoire en mandat complet : AlmaDwell y verse les loyers.";
    if (!values.bank_name) fieldErrors.bank_name = "Obligatoire en mandat complet.";
  }
  if (Object.keys(fieldErrors).length) return { ok: false, error: "Corrige les champs signalés.", fieldErrors };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("landlords").insert({ ...values, created_by: staff.userId } as never)
    .select("id, full_name, reference, phone, is_active").single();
  if (error || !data) return { ok: false, error: "Création impossible. Vérifie tes droits et réessaie." };

  const item = data as QuickLandlord;
  await audit("landlord_created", staff.userId, "landlords", { landlord_id: item.id, from: "listing_form" });
  revalidatePath("/landlords");
  return { ok: true, item };
}

export async function quickCreateFeatureAction(input: { kind: string; name: string; icon: string }): Promise<QuickResult<Feature>> {
  const staff = await requirePermission("properties.manage", "features");
  const kind = input.kind;
  const name = input.name.trim();
  const fieldErrors: Record<string, string> = {};
  if (!featureKind(kind)) fieldErrors.kind = "Liste inconnue.";
  if (name.length < 2) fieldErrors.name = "Nom obligatoire (2 caractères minimum).";
  if (!FEATURE_ICONS[input.icon]) fieldErrors.icon = "Choisis une icône.";
  if (Object.keys(fieldErrors).length) return { ok: false, error: "Corrige les champs signalés.", fieldErrors };

  const supabase = await createSupabaseServerClient();
  // Same stable code rule as the Caractéristiques page: "Machine à laver" → machine-a-laver(-2…).
  const base = slugify(name);
  const { data: taken } = await supabase.from("listing_features").select("code").eq("kind", kind).like("code", `${base}%`);
  const codes = new Set(((taken ?? []) as { code: string }[]).map((row) => row.code));
  let code = base;
  for (let suffix = 2; codes.has(code); suffix++) code = `${base}-${suffix}`;

  const { data, error } = await supabase.from("listing_features")
    .insert({ kind, code, name, icon: input.icon, sort_order: 0, is_active: true } as never).select("*").single();
  if (error || !data) return { ok: false, error: "Ajout impossible. Vérifie tes droits et réessaie." };

  await audit("feature_created", staff.userId, "features", { kind, name, from: "listing_form" });
  revalidatePath("/features");
  return { ok: true, item: data as Feature };
}

// "×" on a feature of the house form: how many houses use it (shown before confirming), then deletion
// from the list (same as the Caractéristiques page: it is removed from every house that had it).
export async function quickFeatureUsageAction(id: string): Promise<number> {
  await requirePermission("properties.manage", "features");
  const supabase = await createSupabaseServerClient();
  const { count } = await supabase.from("listing_feature_values").select("listing_id", { count: "exact", head: true }).eq("feature_id", id);
  return count ?? 0;
}

export async function quickDeleteFeatureAction(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const staff = await requirePermission("properties.manage", "features");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("listing_features").delete().eq("id", id).select("kind, name");
  if (error) return { ok: false, error: "Suppression impossible. Vérifie tes droits et réessaie." };
  if (!data?.length) return { ok: false, error: "Caractéristique introuvable : elle a peut-être déjà été supprimée." };
  const row = data[0] as { kind: string; name: string };
  await audit("feature_deleted", staff.userId, "features", { feature_id: id, kind: row.kind, name: row.name, from: "listing_form" });
  revalidatePath("/features");
  return { ok: true };
}
