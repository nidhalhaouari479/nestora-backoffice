"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { slugify } from "@/lib/catalog";
import { formValues, type ActionState } from "@/lib/forms";
import { uploadPhoto, validatePhoto } from "@/lib/storage";

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

// Current display order (same sort as the table and the student app).
async function currentOrder(supabase: Supabase) {
  const { data, error } = await supabase.from("universities").select("id, sort_order").order("sort_order").order("name");
  if (error) throw new Error(error.message);
  return (data ?? []) as { id: string; sort_order: number }[];
}

// Renumbers 1, 2, 3… following `ids`; only rows whose position changed are written.
async function writeOrder(supabase: Supabase, ids: string[], rows: { id: string; sort_order: number }[]) {
  const before = new Map(rows.map((row) => [row.id, row.sort_order]));
  const changes = ids.map((id, index) => ({ id, sort_order: index + 1 })).filter((row) => before.get(row.id) !== row.sort_order);
  const results = await Promise.all(changes.map((row) =>
    supabase.from("universities").update({ sort_order: row.sort_order } as never).eq("id", row.id)));
  const failed = results.find((result) => result.error);
  if (failed?.error) throw new Error(failed.error.message);
}

// Puts `id` at `position` (1 = first); the faculties after it move down by one.
async function placeFaculty(supabase: Supabase, id: string, position: number) {
  const rows = await currentOrder(supabase);
  const others = rows.map((row) => row.id).filter((other) => other !== id);
  const index = Math.min(Math.max(Math.round(position) - 1, 0), others.length);
  others.splice(index, 0, id);
  await writeOrder(supabase, others, rows);
}

type QuickResult = { error?: string };

// Drag-and-drop / arrows in the table: `ids` is the complete list in its new order.
export async function reorderFacultiesAction(ids: string[]): Promise<QuickResult> {
  const staff = await requirePermission("universities.manage", "universities");
  const supabase = await createSupabaseServerClient();
  try {
    const rows = await currentOrder(supabase);
    const known = new Set(rows.map((row) => row.id));
    if (ids.length !== known.size || new Set(ids).size !== ids.length || ids.some((id) => !known.has(id))) {
      return { error: "La liste a changé entre-temps. Recharge la page et réessaie." };
    }
    await writeOrder(supabase, ids, rows);
  } catch {
    return { error: "Ordre non enregistré. Vérifie tes droits et réessaie." };
  }
  await audit("faculties_reordered", staff.userId, "universities", { order: ids });
  revalidatePath("/universities");
  return {};
}

export async function saveFacultyAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("universities.manage", "universities");
  const id = text(formData, "id");
  const name = text(formData, "name");
  const shortName = text(formData, "short_name");
  const image = formData.get("image");
  const fail = (error: string, fieldErrors?: Record<string, string>) => ({ error, fieldErrors, values: formValues(formData) });

  const fieldErrors: Record<string, string> = {};
  if (name.length < 2) fieldErrors.name = "Nom de la faculté obligatoire.";
  if (shortName.length < 2) fieldErrors.short_name = "Nom court obligatoire (affiché dans l’application).";
  const hasImage = image instanceof File && image.size > 0;
  const imageError = hasImage ? validatePhoto(image) : null;
  if (imageError) fieldErrors.image = imageError;
  const isPartner = formData.get("is_partner") === "on";
  const discountText = text(formData, "partner_discount_pct").replace(",", ".");
  const monthsText = text(formData, "partner_discount_months");
  const discount = Number(discountText);
  const months = Number(monthsText);
  if (isPartner) {
    if (discountText === "" || !Number.isFinite(discount) || discount <= 0 || discount > 100) fieldErrors.partner_discount_pct = "Pourcentage entre 0,5 et 100.";
    if (monthsText === "" || !Number.isInteger(months) || months < 1 || months > 24) fieldErrors.partner_discount_months = "Nombre de mois entre 1 et 24.";
  }
  if (Object.keys(fieldErrors).length) return fail("Corrige les champs signalés.", fieldErrors);

  let imageUrl = text(formData, "image_url") || null;
  if (hasImage) {
    try {
      imageUrl = await uploadPhoto("universities", image);
    } catch {
      return fail("L’image n’a pas pu être envoyée. Réessaie.");
    }
  }

  const values = {
    name,
    short_name: shortName,
    city: text(formData, "city") || "Tunis",
    image_url: imageUrl,
    is_active: formData.get("is_active") === "on",
    is_partner: isPartner,
    partner_discount_pct: isPartner ? discount : null,
    partner_discount_months: isPartner ? months : null,
  };

  const position = Number(text(formData, "position"));
  const supabase = await createSupabaseServerClient();
  if (id) {
    const { error } = await supabase.from("universities").update(values as never).eq("id", id);
    if (error) return fail("Enregistrement impossible. Vérifie tes droits et réessaie.");
  } else {
    const newId = slugify(shortName || name);
    const { error } = await supabase.from("universities").insert({ id: newId, ...values } as never);
    if (error) return fail(error.code === "23505" ? "Une faculté avec ce nom court existe déjà." : "Enregistrement impossible. Vérifie tes droits et réessaie.", error.code === "23505" ? { short_name: "Déjà utilisé." } : undefined);
  }

  // Display position: the faculties from that position onwards move down by one.
  if (Number.isFinite(position) && position >= 1) {
    try {
      await placeFaculty(supabase, id || slugify(shortName || name), position);
    } catch {
      return fail("Faculté enregistrée, mais l’ordre d’affichage n’a pas pu être mis à jour. Réessaie depuis la liste.");
    }
  }

  await audit(id ? "faculty_updated" : "faculty_created", staff.userId, "universities", { faculty: id || slugify(shortName || name) });
  revalidatePath("/universities");
  redirect(`/universities?saved=${id ? "updated" : "created"}`);
}
