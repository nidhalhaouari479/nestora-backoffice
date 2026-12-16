import { randomUUID } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export const MEDIA_BUCKET = "nestora-media";
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const ALLOWED_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export function validatePhoto(file: File) {
  if (!ALLOWED_TYPES[file.type]) return "Formats acceptés : JPG, PNG ou WebP.";
  if (file.size > MAX_PHOTO_BYTES) return "Chaque photo doit faire moins de 3 Mo.";
  return null;
}

// ---------------------------------------------------------------------------
// Listing videos: too large for a server action, so the browser sends the file straight to the
// public bucket through a one-time signed upload link created here (after the permission check).
// ---------------------------------------------------------------------------
export const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const VIDEO_TYPES: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" };
export const VIDEO_FOLDER = "listings-videos";

export function validateVideo(type: string, size: number) {
  if (!VIDEO_TYPES[type]) return "Formats acceptés : MP4, WebM ou MOV.";
  if (!Number.isFinite(size) || size <= 0) return "Fichier vidéo vide.";
  if (size > MAX_VIDEO_BYTES) return "La vidéo doit faire moins de 50 Mo. Compresse-la ou raccourcis-la.";
  return null;
}

export async function createVideoUpload(type: string) {
  const path = `${VIDEO_FOLDER}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${VIDEO_TYPES[type]}`;
  const storage = getSupabaseAdmin().storage.from(MEDIA_BUCKET);
  const { data, error } = await storage.createSignedUploadUrl(path);
  if (error || !data) throw new Error(error?.message ?? "Lien d’envoi indisponible.");
  return { signedUrl: data.signedUrl, publicUrl: storage.getPublicUrl(path).data.publicUrl };
}

// Only videos sent through createVideoUpload() can be saved on a listing.
export function isListingVideoUrl(url: string) {
  const prefix = getSupabaseAdmin().storage.from(MEDIA_BUCKET).getPublicUrl(`${VIDEO_FOLDER}/`).data.publicUrl;
  return url.startsWith(prefix) && /^\d{4}-\d{2}\/[0-9a-f-]{36}\.(mp4|webm|mov)$/.test(url.slice(prefix.length));
}

// ---------------------------------------------------------------------------
// Signed contracts: private bucket, read through short-lived signed URLs only.
// ---------------------------------------------------------------------------
export const CONTRACTS_BUCKET = "contract-documents";
export const MAX_CONTRACT_BYTES = 10 * 1024 * 1024;
const CONTRACT_TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// null = no file chosen.
export function contractFile(formData: FormData, key = "document") {
  const file = formData.get(key);
  return file instanceof File && file.size > 0 ? file : null;
}

export function validateContractDocument(file: File) {
  if (!CONTRACT_TYPES[file.type]) return "Formats acceptés : PDF, JPG, PNG ou WebP.";
  if (file.size > MAX_CONTRACT_BYTES) return "Le document doit faire moins de 10 Mo.";
  return null;
}

// Returns the path inside the private bucket (stored in document_path).
export async function uploadContractDocument(kind: "nestora" | "students", landlordId: string, file: File) {
  const path = `${landlordId}/${kind}/${new Date().toISOString().slice(0, 10)}-${randomUUID()}.${CONTRACT_TYPES[file.type]}`;
  const { error } = await getSupabaseAdmin().storage.from(CONTRACTS_BUCKET)
    .upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (error) throw new Error(`Envoi du document impossible : ${error.message}`);
  return path;
}

export async function removeContractDocument(path: string | null) {
  if (path) await getSupabaseAdmin().storage.from(CONTRACTS_BUCKET).remove([path]);
}

// Signed links (1 h) for the documents shown on a page.
export async function signContractDocuments(paths: string[]) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return new Map<string, string>();
  const { data } = await getSupabaseAdmin().storage.from(CONTRACTS_BUCKET).createSignedUrls(unique, 3600);
  return new Map((data ?? []).filter((item) => item.signedUrl && item.path).map((item) => [item.path as string, item.signedUrl]));
}

// Uploads with the service role after the caller's permission was checked; returns the public URL.
export async function uploadPhoto(folder: "listings" | "universities", file: File) {
  const path = `${folder}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${ALLOWED_TYPES[file.type]}`;
  const storage = getSupabaseAdmin().storage.from(MEDIA_BUCKET);
  const { error } = await storage.upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (error) throw new Error(`Upload impossible : ${error.message}`);
  return storage.getPublicUrl(path).data.publicUrl;
}
