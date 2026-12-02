"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formValues, type ActionState } from "@/lib/forms";

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

// Amount in TND, 0 to 10 000 with at most 2 decimals; null when invalid.
function money(formData: FormData, key: string) {
  const raw = text(formData, key).replace(",", ".");
  const value = Number(raw);
  if (raw === "" || !Number.isFinite(value) || value < 0 || value > 10000 || !/^\d+(\.\d{1,2})?$/.test(raw)) return null;
  return value;
}

// Bank name, company RIB (shown to students for Instant Booking), the price of a paid visit and the wallet amounts.
export async function saveSettingsAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("settings.manage", "settings");
  const bank = text(formData, "company_bank_name");
  const rib = text(formData, "company_rib").replace(/\s+/g, " ");
  const feeText = text(formData, "visit_fee_tnd");
  const fee = Number(feeText);
  const markupText = text(formData, "listing_markup_pct").replace(",", ".");
  const markup = Number(markupText);
  const clientText = text(formData, "client_commission_pct").replace(",", ".");
  const clientPct = Number(clientText);
  const wallet = {
    start_wallet: money(formData, "start_wallet"),
    referral_owner_reward: money(formData, "referral_owner_reward"),
    referral_user_reward: money(formData, "referral_user_reward"),
  };
  const fail = (error: string, fieldErrors?: Record<string, string>) => ({ error, fieldErrors, values: formValues(formData) });

  const fieldErrors: Record<string, string> = {};
  if (bank.length < 2) fieldErrors.company_bank_name = "Nom de la banque obligatoire.";
  if (bank.length > 120) fieldErrors.company_bank_name = "120 caractères maximum.";
  const digits = rib.replace(/\D/g, "");
  if (!/^[\d ]+$/.test(rib) || digits.length !== 20) fieldErrors.company_rib = "Le RIB tunisien compte 20 chiffres.";
  if (feeText === "" || !Number.isInteger(fee) || fee < 0 || fee > 10000) fieldErrors.visit_fee_tnd = "Montant en TND, nombre entier entre 0 et 10 000.";
  if (markupText === "" || !Number.isFinite(markup) || markup < 0 || markup > 100) fieldErrors.listing_markup_pct = "Pourcentage entre 0 et 100.";
  if (clientText === "" || !Number.isFinite(clientPct) || clientPct < 0 || clientPct >= 100) fieldErrors.client_commission_pct = "Pourcentage entre 0 et 99.";
  for (const [key, value] of Object.entries(wallet)) {
    if (value === null) fieldErrors[key] = "Montant en TND entre 0 et 10 000 (2 décimales maximum).";
  }
  if (Object.keys(fieldErrors).length) return fail("Corrige les champs signalés.", fieldErrors);

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("app_settings")
    .update({ company_bank_name: bank, company_rib: rib, visit_fee_tnd: fee, listing_markup_pct: markup, client_commission_pct: clientPct, ...wallet, updated_at: new Date().toISOString(), updated_by: staff.userId } as never)
    .eq("id", true);
  if (error) {
    console.error(`[settings] ${error.code}: ${error.message}`);
    return fail(error.code === "42501" ? "Enregistrement impossible : tu n’as pas le droit de modifier les réglages." : `Enregistrement impossible (${error.message}).`);
  }

  await audit("settings_updated", staff.userId, "settings", { bank, visit_fee_tnd: fee, listing_markup_pct: markup, client_commission_pct: clientPct, ...wallet });
  revalidatePath("/settings");
  revalidatePath("/properties");
  redirect("/settings?saved=updated");
}
