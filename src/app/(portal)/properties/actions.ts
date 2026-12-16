"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { LISTING_GENDERS, LISTING_STATUSES, LISTING_TYPES, featureKind, slugify } from "@/lib/catalog";
import { formValues, type ActionState } from "@/lib/forms";
import { createVideoUpload, isListingVideoUrl, uploadPhoto, validatePhoto, validateVideo } from "@/lib/storage";

const MAX_PHOTOS = 8;

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function integer(formData: FormData, key: string) {
  const raw = text(formData, key);
  return raw === "" ? null : Number.isInteger(Number(raw)) ? Number(raw) : NaN;
}

// Turns a database error into a message the team can act on (the raw error is logged on the server).
function saveErrorMessage(error: { code?: string; message: string; details?: string | null; hint?: string | null }) {
  console.error("[properties] admin_save_listing:", error.code, error.message, error.details ?? "", error.hint ?? "");
  // Messages raised by admin_save_listing are already in French.
  if (error.code === "23514" || error.code === "P0002") return error.message;
  if (error.code === "42501") return "Tu n’as pas le droit d’ajouter ou modifier des maisons (permission properties.manage).";
  if (error.code === "PGRST202" || error.code === "42883") return "La fonction admin_save_listing n’existe pas dans la base (ou n’a pas les bons paramètres) : applique les migrations Supabase.";
  if (error.code === "22P02" && /listing_type/.test(error.message)) return "Ce type de logement n’existe pas dans la base : applique la migration 202611090011 (type « Autre »).";
  if (error.code === "23505") return "Une maison avec ces informations existe déjà (doublon).";
  if (error.code === "23503") return "Le client ou une faculté choisie n’existe plus. Recharge la page et réessaie.";
  return `Enregistrement impossible (${error.code ?? "erreur"} : ${error.message}).`;
}

export async function saveListingAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("properties.manage", "properties");
  const id = text(formData, "id") || null;
  const fail = (error: string, fieldErrors?: Record<string, string>) => ({ error, fieldErrors, values: formValues(formData) });

  const title = text(formData, "title");
  const listingType = text(formData, "listing_type");
  const customType = listingType === "other" ? text(formData, "listing_type_custom") : "";
  const publicMaps = text(formData, "maps_url");
  const privateMaps = text(formData, "private_maps_url");
  const status = text(formData, "status") || "draft";
  const landlordId = text(formData, "landlord_id");
  const faculties = formData.getAll("faculties").map(String).filter(Boolean);
  const price = integer(formData, "price_tnd");
  const salePrice = integer(formData, "sale_price_tnd");
  const gender = text(formData, "gender");
  const capacity = integer(formData, "capacity") ?? 1;
  const places = integer(formData, "available_places") ?? 1;
  const walk = integer(formData, "walk_minutes") ?? 10;
  const score = integer(formData, "confidence_score");
  // 3 students at most can hold a house at the same time (enforced by the database too).
  const holdTotal = Math.min(Math.max(integer(formData, "hold_slots_total") ?? 3, 0), 3);
  const availableFrom = text(formData, "available_from");
  const keptPhotos = formData.getAll("keep_photos").map(String).filter(Boolean);
  const newPhotos = formData.getAll("photos").filter((file): file is File => file instanceof File && file.size > 0);
  const videoUrl = text(formData, "video_url");
  const supabase = await createSupabaseServerClient();

  // Ticked features with their value, checked against the list each one belongs to.
  const featureIds = [...new Set(formData.getAll("features").map(String).filter(Boolean))];
  const { data: featureRows } = featureIds.length
    ? await supabase.from("listing_features").select("id, kind, name").in("id", featureIds)
    : { data: [] };
  const features = ((featureRows ?? []) as { id: string; kind: string; name: string }[]).map((feature) => ({
    ...feature, value: text(formData, `feature_value_${feature.id}`), input: featureKind(feature.kind)?.input,
  }));

  const fieldErrors: Record<string, string> = {};
  if (title.length < 3) fieldErrors.title = "Titre obligatoire (3 caractères minimum).";
  if (!LISTING_TYPES.some((type) => type.value === listingType)) fieldErrors.listing_type = "Choisis un type de logement.";
  if (!LISTING_STATUSES.some((item) => item.value === status)) fieldErrors.status = "Statut invalide.";
  if (listingType === "other" && (customType.length < 2 || customType.length > 60)) fieldErrors.listing_type_custom = "Précise le type (2 à 60 caractères).";
  if (publicMaps && !/^https?:\/\/\S+$/i.test(publicMaps)) fieldErrors.maps_url = "Lien http(s) invalide.";
  if (privateMaps && !/^https?:\/\/\S+$/i.test(privateMaps)) fieldErrors.private_maps_url = "Lien http(s) invalide.";
  if (!landlordId) fieldErrors.landlord_id = "Choisis le client propriétaire de la maison.";
  if (faculties.length === 0) fieldErrors.faculties = "Choisis au moins une faculté.";
  if (!text(formData, "neighborhood")) fieldErrors.neighborhood = "Quartier obligatoire.";
  if (!price || price <= 0) fieldErrors.price_tnd = "Prix mensuel invalide.";
  if (salePrice !== null && (!Number.isInteger(salePrice) || salePrice <= 0 || (price !== null && salePrice >= price))) fieldErrors.sale_price_tnd = "Doit être inférieur au prix.";
  if (!LISTING_GENDERS.some((item) => item.value === gender)) fieldErrors.gender = "Coche filles, garçons ou tous.";
  features.forEach((feature) => {
    if (feature.input === "minutes" && !/^\d{1,3}$/.test(feature.value)) fieldErrors[`feature_${feature.id}`] = "Nombre de minutes (0 à 999).";
    if (feature.input === "required" && !feature.value) fieldErrors[`feature_${feature.id}`] = "Valeur obligatoire.";
  });
  if (!Number.isInteger(capacity) || capacity < 1) fieldErrors.capacity = "Capacité minimum : 1.";
  if (!Number.isInteger(places) || places < 0 || places > capacity) fieldErrors.available_places = "Entre 0 et la capacité.";
  if (!Number.isInteger(walk) || walk < 0) fieldErrors.walk_minutes = "Nombre de minutes invalide.";
  if (score !== null && (!Number.isInteger(score) || score < 0 || score > 100)) fieldErrors.confidence_score = "Score entre 0 et 100.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(availableFrom)) fieldErrors.available_from = "Date de disponibilité obligatoire.";
  if (keptPhotos.length + newPhotos.length > MAX_PHOTOS) fieldErrors.photos = `${MAX_PHOTOS} photos maximum.`;
  const photoError = newPhotos.map(validatePhoto).find(Boolean);
  if (photoError) fieldErrors.photos = photoError;
  if (status === "published" && keptPhotos.length + newPhotos.length === 0) fieldErrors.photos = "Ajoute au moins une photo avant de publier.";
  if (videoUrl && !isListingVideoUrl(videoUrl)) fieldErrors.video_url = "Vidéo invalide : renvoie-la depuis ce formulaire.";
  if (Object.keys(fieldErrors).length) return fail("Corrige les champs signalés.", fieldErrors);

  let uploaded: string[];
  try {
    uploaded = await Promise.all(newPhotos.map((file) => uploadPhoto("listings", file)));
  } catch (uploadError) {
    console.error("[properties] photo upload:", uploadError);
    return fail(`Les photos n’ont pas pu être envoyées (${uploadError instanceof Error ? uploadError.message : "erreur inconnue"}). Réessaie.`);
  }

  const data: Record<string, unknown> = {
    slug: slugify(text(formData, "slug") || title),
    title,
    short_title: text(formData, "short_title"),
    headline: text(formData, "headline"),
    tagline: text(formData, "tagline"),
    description: text(formData, "description"),
    listing_type: listingType,
    landlord_id: landlordId,
    neighborhood: text(formData, "neighborhood"),
    city: text(formData, "city"),
    maps_url: text(formData, "maps_url"),
    price_tnd: price,
    sale_price_tnd: salePrice ?? "",
    gender,
    walk_minutes: walk,
    capacity,
    available_places: places,
    hold_slots_total: holdTotal,
    hold_slots_available: Math.min(Math.max(integer(formData, "hold_slots_available") ?? holdTotal, 0), holdTotal),
    available_from: availableFrom,
    status,
    confidence_score: score === null ? "" : score,
  };
  // Trust flags (verified_onsite…) follow the ticked « Confiance » items (trigger, migration 202612120003).

  const photos = [...keptPhotos, ...uploaded].map((url) => ({ url, alt: title }));
  const featureValues = features.map((feature) => ({ id: feature.id, value: feature.input === "none" ? "" : feature.value }));

  const { data: savedId, error } = await supabase.rpc("admin_save_listing", {
    p_id: id, p_data: data, p_university_ids: faculties, p_photos: photos, p_features: featureValues,
  } as never);
  if (error) return fail(saveErrorMessage(error));

  // Fields outside admin_save_listing: custom type (202611090011), presentation video (202612160005, public)
  // and exact address (team only).
  // properties.manage was checked above, so the service role is used.
  const admin = getSupabaseAdmin();
  const listingId = savedId as string;
  const [typeResult, privateResult] = await Promise.all([
    admin.from("listings").update({ listing_type_custom: customType || null } as never).eq("id", listingId),
    admin.from("listing_private_info").upsert({ listing_id: listingId, private_maps_url: privateMaps || null, updated_at: new Date().toISOString(), updated_by: staff.userId } as never),
  ]);
  if (typeResult.error || privateResult.error) {
    console.error("[properties] extra fields:", typeResult.error?.message, privateResult.error?.message);
    return fail("Maison enregistrée, mais le type « Autre » ou le lien privé n’ont pas pu l’être : applique la migration 202611090011 puis réenregistre.");
  }

  // Without migration 202612160005 the column is missing: only a problem when a video was sent.
  const videoResult = await admin.from("listings").update({ video_url: videoUrl || null } as never).eq("id", listingId);
  if (videoResult.error && videoUrl) {
    console.error("[properties] video:", videoResult.error.message);
    return fail("Maison enregistrée, mais pas sa vidéo : applique la migration 202612160005 (vidéo des maisons) puis réenregistre.");
  }

  await audit(id ? "listing_updated" : "listing_created", staff.userId, "properties", { listing_id: savedId, faculties, landlord_id: landlordId });
  revalidatePath("/properties");
  redirect(`/properties?saved=${id ? "updated" : "created"}`);
}

// One-time link for sending a presentation video straight from the browser to the media bucket
// (a video is too large to go through the form). The URL is then saved with the house.
export async function createListingVideoUploadAction(type: string, size: number): Promise<
  { ok: true; signedUrl: string; publicUrl: string } | { ok: false; error: string }
> {
  await requirePermission("properties.manage", "properties");
  const problem = validateVideo(type, size);
  if (problem) return { ok: false, error: problem };
  try {
    return { ok: true, ...(await createVideoUpload(type)) };
  } catch (uploadError) {
    console.error("[properties] video upload link:", uploadError);
    return { ok: false, error: "Envoi de la vidéo indisponible pour le moment. Réessaie." };
  }
}
