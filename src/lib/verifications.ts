import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { Tone } from "@/lib/ops";

// « Demandes de vérification » (migration 202611250003): identity, faculty and profile photo sent by
// students. Documents live in a private bucket and are shown through short-lived signed links.
// The phone is verified by SMS in the student app (service not connected yet): shown here as info only.

export const DOCUMENTS_BUCKET = "student-documents";

export type VerificationKind = "identity" | "faculty" | "photo";
export type VerificationStatus = "pending" | "approved" | "rejected";

export type VerificationRequest = {
  id: string;
  kind: VerificationKind;
  status: VerificationStatus;
  document_type: "cin" | "passport" | "enrollment_certificate" | "student_card" | "photo";
  document_number: string | null;
  file_paths: string[];
  submitted_at: string;
  review_note: string | null;
  reviewed_at: string | null;
  reviewer_name: string | null;
  university_name: string | null;
  previous_rejections: number;
  student: {
    user_id: string; profile_id: string | null; name: string | null; email: string | null;
    phone: string | null; phone_verified: boolean; university_name: string | null;
  };
};

export type VerificationCounts = { pending: number; approved: number; rejected: number; all: number };

export const KIND_LABELS: Record<VerificationKind, string> = {
  identity: "Identité",
  faculty: "Faculté",
  photo: "Photo de profil",
};

export const DOCUMENT_LABELS: Record<VerificationRequest["document_type"], string> = {
  cin: "Carte d’identité",
  passport: "Passeport",
  enrollment_certificate: "Attestation d’inscription",
  student_card: "Carte étudiant",
  photo: "Photo",
};

export const STATUS_LABELS: Record<VerificationStatus, { label: string; tone: Tone }> = {
  pending: { label: "À vérifier", tone: "warning" },
  approved: { label: "Acceptée", tone: "success" },
  rejected: { label: "Refusée", tone: "danger" },
};

// Name of each file of a request, in the order sent by the app.
export function fileLabels(item: Pick<VerificationRequest, "document_type" | "file_paths">) {
  if (item.document_type === "cin") return ["Recto", "Verso"];
  if (item.document_type === "passport") return ["Page photo"];
  if (item.document_type === "student_card") return ["Recto", "Verso"];
  if (item.document_type === "photo") return ["Photo"];
  return item.file_paths.map((_, index) => (item.file_paths.length > 1 ? `Document ${index + 1}` : "Document"));
}

export async function listVerifications(filters: { status: string; kind: string; q: string }) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("staff_verification_requests", { p_status: filters.status, p_kind: filters.kind, p_search: filters.q } as never);
  if (error) {
    console.warn(`[verifications] ${error.code} ${error.message}`);
    return { counts: null, items: [] as VerificationRequest[], error: error.code === "42501" ? "forbidden" : error.message };
  }
  const result = data as { counts: VerificationCounts; items: VerificationRequest[] };
  return { counts: result.counts, items: result.items, error: null };
}

// Signed links (15 min) for every document on the page; read with the service role after the
// caller's permission was checked by staff_verification_requests.
export async function signDocuments(paths: string[]) {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return new Map<string, string>();
  const { data } = await getSupabaseAdmin().storage.from(DOCUMENTS_BUCKET).createSignedUrls(unique, 900);
  return new Map((data ?? []).filter((item) => item.signedUrl && item.path).map((item) => [item.path as string, item.signedUrl]));
}

export function isImage(path: string) {
  return /\.(jpe?g|png|webp)$/i.test(path);
}
