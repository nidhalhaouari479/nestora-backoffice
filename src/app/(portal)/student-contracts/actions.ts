"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { logContractEvent } from "@/lib/contract-events";
import { formValues, type ActionState } from "@/lib/forms";
import { getListingMarkupPct } from "@/lib/catalog";
import { markedUpPrice } from "@/lib/catalog-shared";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EDITABLE = ["draft", "active"];
const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

const LABELS: Record<string, string> = {
  student_name: "nom", student_phone: "téléphone", owner_rent_tnd: "loyer", deposit_tnd: "caution",
  start_date: "entrée", end_date: "fin", signed_on: "signature", notes: "notes",
};

// « Modifier le contrat »: every student contract that is not finished (Brouillon or En vigueur).
// Same rule as the creation: the rent entered is the owner's share, the student pays it + the AlmaDwell percentage.
// Monthly statements already generated keep their amounts; the next ones use the new terms.
export async function updateLeaseContractAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlords.manage", "student-contracts");
  const id = text(formData, "id");
  const values = {
    student_name: text(formData, "student_name"),
    student_phone: text(formData, "student_phone"),
    owner_rent_tnd: Number(text(formData, "owner_rent_tnd")),
    deposit_tnd: Number(text(formData, "deposit_tnd") || 0),
    start_date: text(formData, "start_date"),
    end_date: text(formData, "end_date"),
    signed_on: text(formData, "signed_on") || null,
    notes: text(formData, "notes").slice(0, 2000),
  };

  const fieldErrors: Record<string, string> = {};
  if (values.student_name.length < 2) fieldErrors.student_name = "Nom de l’étudiant obligatoire.";
  if (values.student_phone.replace(/\D/g, "").length < 8) fieldErrors.student_phone = "Numéro invalide (8 chiffres minimum).";
  if (!Number.isInteger(values.owner_rent_tnd) || values.owner_rent_tnd <= 0) fieldErrors.owner_rent_tnd = "Loyer saisi en TND (nombre entier).";
  if (!Number.isInteger(values.deposit_tnd) || values.deposit_tnd < 0) fieldErrors.deposit_tnd = "Caution en TND (0 si aucune).";
  if (!DATE.test(values.start_date)) fieldErrors.start_date = "Date d’entrée obligatoire.";
  if (!DATE.test(values.end_date) || values.end_date < values.start_date) fieldErrors.end_date = "La fin doit être après l’entrée.";
  if (values.signed_on && !DATE.test(values.signed_on)) fieldErrors.signed_on = "Date invalide.";
  if (Object.keys(fieldErrors).length) return { error: "Corrige les champs signalés.", fieldErrors, values: formValues(formData) };

  const supabase = await createSupabaseServerClient();
  const { data: current } = await supabase.from("lease_contracts").select("*").eq("id", id).maybeSingle();
  const before = current as (Record<string, unknown> & { status: string }) | null;
  if (!before) return { error: "Contrat introuvable.", values: formValues(formData) };
  if (!EDITABLE.includes(before.status)) return { error: "Un contrat terminé ou annulé ne peut plus être modifié.", values: formValues(formData) };

  const { data, error } = await supabase.from("lease_contracts")
    .update({ ...values, monthly_rent_tnd: markedUpPrice(values.owner_rent_tnd, await getListingMarkupPct()) } as never)
    .eq("id", id).in("status", EDITABLE).select("id");
  if (error) return { error: `Enregistrement impossible (${error.message}).`, values: formValues(formData) };
  if (!data?.length) return { error: "Modification refusée. Vérifie tes droits et réessaie.", values: formValues(formData) };

  const changed = (Object.keys(values) as (keyof typeof values)[]).filter((key) => String(before[key] ?? "") !== String(values[key] ?? ""));
  await logContractEvent("lease", id, changed.length ? `Contrat modifié : ${changed.map((key) => LABELS[key]).join(", ")}` : "Contrat enregistré sans changement", staff);
  await audit("lease_contract_saved", staff.userId, "student-contracts", { lease_id: id, changed });
  revalidatePath(`/student-contracts/${id}`);
  revalidatePath("/student-contracts");
  return {};
}
