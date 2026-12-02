import { randomUUID } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

// Server helpers of the finance pages. Callers check the staff permission first (requirePermission):
// every read and write here uses the service role.

export const PROOFS_BUCKET = "payment-proofs";
const MAX_PROOF_BYTES = 10 * 1024 * 1024;
const PROOF_TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

type Actor = { userId: string; fullName: string };
export type EntityKind = "booking_payment" | "rent_payment" | "settlement" | "finance_case";
export type EventKind = "booking_payment" | "statement" | "finance_case";
export type FinanceEvent = { id: string; action: string; note: string | null; actor_name: string | null; created_at: string };

export function referenceKey(reference: string) {
  return reference.trim().replace(/\s+/g, " ").toUpperCase();
}

// Who already holds a reference (null = free, or held by this same entity).
export async function referenceOwner(reference: string, self?: { kind: EntityKind; id: string }) {
  const { data } = await getSupabaseAdmin().from("finance_references").select("entity_kind, entity_id, reference")
    .eq("reference_key", referenceKey(reference)).maybeSingle();
  const row = data as { entity_kind: EntityKind; entity_id: string; reference: string } | null;
  if (!row || (self && row.entity_kind === self.kind && row.entity_id === self.id)) return null;
  return row;
}

// Reserves a reference for one entity. false = already used elsewhere (unique key).
export async function claimReference(reference: string, kind: EntityKind, id: string, actor: Actor) {
  const admin = getSupabaseAdmin();
  const owner = await referenceOwner(reference, { kind, id });
  if (owner) return false;
  const { error } = await admin.from("finance_references").upsert({
    reference_key: referenceKey(reference), reference: reference.trim(), entity_kind: kind, entity_id: id, created_by: actor.userId,
  } as never, { onConflict: "reference_key", ignoreDuplicates: true });
  if (error) return false;
  const again = await referenceOwner(reference, { kind, id });
  return !again;
}

export async function releaseReferences(kind: EntityKind, id: string, keep?: string) {
  let query = getSupabaseAdmin().from("finance_references").delete().eq("entity_kind", kind).eq("entity_id", id);
  if (keep) query = query.neq("reference_key", referenceKey(keep));
  await query;
}

export async function logFinanceEvent(kind: EventKind, id: string, action: string, note: string | null, actor: Actor | { userId: null; fullName: string }) {
  const { error } = await getSupabaseAdmin().from("finance_events").insert({
    entity_kind: kind, entity_id: id, action, note, actor_id: actor.userId, actor_name: actor.fullName,
  } as never);
  if (error) console.error(`[finance_events] ${error.message}`);
}

export async function loadFinanceEvents(kind: EventKind, ids: string[]) {
  const map = new Map<string, FinanceEvent[]>();
  if (ids.length === 0) return map;
  const { data } = await getSupabaseAdmin().from("finance_events").select("id, entity_id, action, note, actor_name, created_at")
    .eq("entity_kind", kind).in("entity_id", ids).order("created_at", { ascending: false }).limit(2000);
  for (const row of (data ?? []) as (FinanceEvent & { entity_id: string })[]) {
    const list = map.get(row.entity_id) ?? [];
    list.push(row);
    map.set(row.entity_id, list);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Justificatifs (bucket privé payment-proofs, dossier staff/)
// ---------------------------------------------------------------------------
export function proofFile(formData: FormData, key = "file") {
  const file = formData.get(key);
  return file instanceof File && file.size > 0 ? file : null;
}

export function validateProof(file: File) {
  if (!PROOF_TYPES[file.type]) return "Formats acceptés : PDF, PNG, JPG ou WebP.";
  if (file.size > MAX_PROOF_BYTES) return "Le fichier doit faire moins de 10 Mo.";
  return null;
}

export async function uploadProof(folder: "booking" | "rent", entityId: string, file: File) {
  const path = `staff/${folder}/${entityId}/${new Date().toISOString().slice(0, 10)}-${randomUUID()}.${PROOF_TYPES[file.type]}`;
  const { error } = await getSupabaseAdmin().storage.from(PROOFS_BUCKET)
    .upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: false });
  if (error) throw new Error(`Envoi du justificatif impossible : ${error.message}`);
  return path;
}

export async function signProofs(paths: (string | null | undefined)[]) {
  const unique = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  if (unique.length === 0) return new Map<string, string>();
  const { data } = await getSupabaseAdmin().storage.from(PROOFS_BUCKET).createSignedUrls(unique, 3600);
  return new Map((data ?? []).filter((item) => item.signedUrl && item.path).map((item) => [item.path as string, item.signedUrl]));
}

export function fileName(path: string | null | undefined) {
  return path ? path.split("/").pop() ?? path : null;
}

// Display names of students (profiles), falling back to the name stored on the record.
export async function studentNames(ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (unique.length === 0) return new Map<string, { name: string; email: string | null }>();
  const { data } = await getSupabaseAdmin().from("student_profiles").select("user_id, first_name, last_name, email").in("user_id", unique);
  return new Map(((data ?? []) as { user_id: string; first_name: string; last_name: string; email: string | null }[])
    .map((row) => [row.user_id, { name: `${row.first_name} ${row.last_name}`.trim(), email: row.email }]));
}
