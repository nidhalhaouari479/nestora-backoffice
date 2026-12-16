"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { audit } from "@/lib/auth/audit";
import { requireLandlord } from "@/lib/auth/landlord";
import { CLIENT_CALENDAR_PERMISSIONS, runCalendarChange, type CalendarActionResult } from "@/lib/calendar-actions";
import { CLIENT_HOUSE_STATES, isClientHouseState } from "@/lib/client-house-shared";

export type ClientFormState = { error?: string } | undefined;

// Client portal sign-in: e-mail + password set by the team on the client record. No code.
export async function clientLoginAction(_state: ClientFormState, formData: FormData): Promise<ClientFormState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Renseigne ton adresse e-mail et ton mot de passe." };

  const supabase = await createSupabaseServerClient("client");
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    await audit("client_login_failed", null, "client", { email, reason: error?.code ?? "unknown" });
    return { error: error?.status === 429 ? "Trop de tentatives. Patiente quelques minutes." : "Adresse e-mail ou mot de passe incorrect." };
  }

  const { data: landlord } = await getSupabaseAdmin().from("landlords").select("id").eq("user_id", data.user.id).eq("is_active", true).maybeSingle();
  if (!landlord) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "Ce compte n’a pas accès à l’espace client." };
  }
  await audit("client_login_success", data.user.id, "client", { landlord_id: (landlord as { id: string }).id });
  redirect("/client");
}

// The client edits only their own calendar: the id comes from the session, never from the form.
export async function clientCalendarAction(formData: FormData): Promise<CalendarActionResult> {
  const account = await requireLandlord();
  const result = await runCalendarChange(account.id, formData, account.userId, CLIENT_CALENDAR_PERMISSIONS);
  if (result.ok) {
    await audit("client_calendar_updated", account.userId, "client", { landlord_id: account.id, op: String(formData.get("op") ?? "") });
    revalidatePath("/client", "layout");
  }
  return result;
}

function parseSlot(formData: FormData) {
  const date = String(formData.get("date") ?? "");
  const hour = Number(formData.get("hour"));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(hour)) return null;
  return { id: String(formData.get("id") ?? ""), date, hour };
}

// The client accepts a proposed slot or picks another one for a visit of one of their houses.
export async function clientConfirmVisitAction(formData: FormData): Promise<CalendarActionResult> {
  const account = await requireLandlord();
  const slot = parseSlot(formData);
  if (!slot) return { ok: false, error: "Choisis une date et une heure." };
  const { error } = await getSupabaseAdmin().rpc("landlord_confirm_visit", { p_landlord_id: account.id, p_id: slot.id, p_date: slot.date, p_hour: slot.hour } as never);
  if (error) return { ok: false, error: error.code === "42501" ? "Cette demande ne concerne pas une de tes maisons." : error.message };
  await audit("visit_confirmed", account.userId, "client", { visit_id: slot.id, date: slot.date, hour: slot.hour, by: "landlord" });
  revalidatePath("/client", "layout");
  return { ok: true, message: "Visite confirmée. Elle apparaît en vert dans ton calendrier." };
}

export type ClientHouseResult = { ok: true; message: string } | { ok: false; error: string };

const MIGRATION_MISSING = "Fonction pas encore disponible : la migration 202612070001 doit être appliquée par l’équipe AlmaDwell.";

// The house must belong to the signed-in client.
async function ownHouse(landlordId: string, listingId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(listingId)) return null;
  const { data } = await getSupabaseAdmin().from("listings").select("id, title, status").eq("id", listingId).eq("landlord_id", landlordId).maybeSingle();
  return data as { id: string; title: string; status: string } | null;
}

// Disponible (published) ↔ Non disponible (unavailable) ↔ Louée (rented). Drafts and archived houses stay with the team.
// The change is logged in listing_change_requests so the team sees it on the "Demandes clients" page.
export async function clientSetHouseStatusAction(listingId: string, next: string): Promise<ClientHouseResult> {
  const account = await requireLandlord();
  if (!isClientHouseState(next)) return { ok: false, error: "État inconnu." };
  const house = await ownHouse(account.id, listingId);
  if (!house) return { ok: false, error: "Cette maison n’est pas liée à ton compte." };
  if (!isClientHouseState(house.status)) return { ok: false, error: "Cette maison n’est pas encore en ligne : contacte ton conseiller AlmaDwell pour changer son état." };
  if (house.status === next) return { ok: true, message: "État déjà à jour." };

  const admin = getSupabaseAdmin();
  const { error } = await admin.from("listings").update({ status: next } as never).eq("id", house.id).eq("landlord_id", account.id);
  if (error) {
    // 23514: the house is not verified by the team yet (rule of migration 202612120004).
    if (error.code === "23514") return { ok: false, error: "Ta maison doit d’abord être vérifiée par AlmaDwell avant d’être proposée aux étudiants. Contacte ton conseiller." };
    return { ok: false, error: error.code === "22P02" ? MIGRATION_MISSING : "Changement impossible. Réessaie dans un instant." };
  }

  await admin.from("listing_change_requests").insert({
    listing_id: house.id, landlord_id: account.id, kind: "status", from_status: house.status, to_status: next, created_by: account.userId,
  } as never);
  await audit("client_house_status_changed", account.userId, "client", { listing_id: house.id, from: house.status, to: next });
  revalidatePath("/client", "layout");
  revalidatePath("/properties");
  const label = CLIENT_HOUSE_STATES.find((state) => state.value === next)?.label ?? next;
  return { ok: true, message: next === "published" ? "Ta maison est de nouveau proposée aux étudiants." : `Maison marquée « ${label} » : elle n’est plus proposée aux étudiants.` };
}

// "Demander une modification": free message sent to the AlmaDwell team.
export async function clientRequestChangeAction(listingId: string, message: string): Promise<ClientHouseResult> {
  const account = await requireLandlord();
  const text = message.trim();
  if (text.length < 3) return { ok: false, error: "Écris ta demande (3 caractères minimum)." };
  if (text.length > 2000) return { ok: false, error: "Ton message est trop long (2 000 caractères maximum)." };
  const house = await ownHouse(account.id, listingId);
  if (!house) return { ok: false, error: "Cette maison n’est pas liée à ton compte." };

  const { error } = await getSupabaseAdmin().from("listing_change_requests").insert({
    listing_id: house.id, landlord_id: account.id, kind: "change", message: text, created_by: account.userId,
  } as never);
  if (error) return { ok: false, error: error.code === "42P01" || error.code === "PGRST205" ? MIGRATION_MISSING : "Envoi impossible. Réessaie dans un instant." };

  await audit("client_change_requested", account.userId, "client", { listing_id: house.id });
  revalidatePath(`/client/maisons/${house.id}`);
  revalidatePath("/client-requests");
  return { ok: true, message: "Demande envoyée à l’équipe AlmaDwell. Tu verras sa réponse dans « Mes demandes »." };
}
