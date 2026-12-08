"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formValues, type ActionState } from "@/lib/forms";
import { getListingMarkupPct } from "@/lib/catalog";
import { todayInTunis } from "@/lib/calendar";
import { logContractEvent } from "@/lib/contract-events";
import { contractFile, removeContractDocument, uploadContractDocument, validateContractDocument } from "@/lib/storage";
import type { ContractStatus, LandlordMode } from "@/lib/landlord-shared";

// « Contrats clients » : accords commerciaux entre AlmaDwell et ses propriétaires.
// One contract in force per client; activating a new one ends the previous one (after confirmation).

const DATE = /^\d{4}-\d{2}-\d{2}$/;

type ContractRow = {
  id: string; reference: string; landlord_id: string; status: ContractStatus; start_date: string;
  signed_on: string | null; document_path: string | null; document_url: string | null;
};

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function finish(id: string, saved: string): never {
  revalidatePath("/", "layout");
  redirect(`/client-contracts/${id}?saved=${saved}`);
}

async function contractOf(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("landlord_contracts").select("*").eq("id", id).maybeSingle();
  return data as ContractRow | null;
}

async function activeContractOf(landlordId: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("landlord_contracts").select("*").eq("landlord_id", landlordId).eq("status", "active").maybeSingle();
  return data as ContractRow | null;
}

// Create (no id), edit a draft (id) or put a draft in force (id + status=active).
export async function saveClientContractAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlords.manage", "client-contracts");
  const fail = (error: string, fieldErrors?: Record<string, string>): ActionState => ({ error, fieldErrors, values: formValues(formData) });
  const supabase = await createSupabaseServerClient();

  const existing = text(formData, "id") ? await contractOf(text(formData, "id")) : null;
  if (text(formData, "id") && !existing) return fail("Contrat introuvable.");
  if (existing && existing.status !== "draft") return fail("Seul un brouillon peut être modifié. Un contrat en vigueur ou terminé est conservé tel quel.");

  const landlordId = existing?.landlord_id ?? text(formData, "landlord_id");
  const { data: landlordData } = await supabase.from("landlords").select("id, full_name, management_mode, is_active").eq("id", landlordId).maybeSingle();
  const landlord = landlordData as { id: string; full_name: string; management_mode: LandlordMode; is_active: boolean } | null;
  if (!landlord) return fail("Choisis le client.", { landlord_id: "Choisis le client." });

  const values = {
    start_date: text(formData, "start_date"),
    end_date: text(formData, "end_date") || null,
    status: (text(formData, "status") === "active" ? "active" : "draft") as ContractStatus,
    signed_on: text(formData, "signed_on") || null,
    notes: text(formData, "notes"),
  };
  const file = contractFile(formData);
  const fieldErrors: Record<string, string> = {};
  if (!DATE.test(values.start_date)) fieldErrors.start_date = "La date de début est obligatoire.";
  if (values.end_date && (!DATE.test(values.end_date) || values.end_date < values.start_date)) fieldErrors.end_date = "La fin doit être après le début.";
  if (values.signed_on && !DATE.test(values.signed_on)) fieldErrors.signed_on = "Date invalide.";
  if (file) {
    const fileError = validateContractDocument(file);
    if (fileError) fieldErrors.document = fileError;
  }
  if (values.status === "active") {
    if (!values.signed_on) fieldErrors.signed_on = "La date de signature est obligatoire pour mettre le contrat en vigueur.";
    if (!file && !existing?.document_path && !existing?.document_url) fieldErrors.document = "Le contrat signé est obligatoire pour le mettre en vigueur.";
  }
  if (values.status === "active" && !landlord.is_active) fieldErrors.landlord_id = "Ce client est désactivé.";

  // Replacing the contract in force must be confirmed explicitly.
  const current = values.status === "active" ? await activeContractOf(landlord.id) : null;
  const replaces = current && current.id !== existing?.id ? current : null;
  if (replaces && text(formData, "confirm_replace") !== "1") {
    fieldErrors.confirm_replace = `${landlord.full_name} a déjà le contrat ${replaces.reference} en vigueur : confirme son remplacement.`;
  }
  if (Object.keys(fieldErrors).length) return fail("Corrige les champs signalés.", fieldErrors);

  let documentPath: string | null = null;
  try {
    if (file) documentPath = await uploadContractDocument("nestora", landlord.id, file);
  } catch {
    return fail("Le document n’a pas pu être envoyé. Vérifie que la migration 202611090010 est appliquée et réessaie.");
  }

  if (replaces) {
    // The previous contract ends the day the new one takes effect (never before its own start).
    const endDate = values.start_date < replaces.start_date ? replaces.start_date : values.start_date;
    await supabase.from("landlord_contracts").update({ status: "ended", end_date: endDate, end_reason: "Remplacé par un nouvel accord" } as never).eq("id", replaces.id);
  }

  let id = existing?.id ?? "";
  let reference = existing?.reference ?? "";
  if (existing) {
    const changes: Record<string, unknown> = { ...values };
    if (documentPath) changes.document_path = documentPath;
    const { error } = await supabase.from("landlord_contracts").update(changes as never).eq("id", existing.id).eq("status", "draft");
    if (error) {
      await removeContractDocument(documentPath);
      return fail("Enregistrement impossible. Réessaie.");
    }
    if (documentPath) await removeContractDocument(existing.document_path);
  } else {
    const { data, error } = await supabase.from("landlord_contracts")
      .insert({ ...values, commission_rate: await getListingMarkupPct(), document_path: documentPath, landlord_id: landlord.id, management_mode: landlord.management_mode, created_by: staff.userId } as never)
      .select("id, reference").single();
    if (error || !data) {
      await removeContractDocument(documentPath);
      return fail("Création du contrat impossible. Vérifie que les migrations 202611090006 et 202611090010 sont appliquées.");
    }
    ({ id, reference } = data as { id: string; reference: string });
  }

  if (replaces) {
    await logContractEvent("client", replaces.id, `Contrat terminé lors du remplacement par ${reference}`, staff);
  }
  const message = !existing
    ? `Contrat créé ${values.status === "active" ? "et mis en vigueur" : "en brouillon"}`
    : values.status === "active" ? "Brouillon mis en vigueur" : "Brouillon modifié";
  await logContractEvent("client", id, replaces ? `${message} · remplace ${replaces.reference}` : message, staff);
  if (file) await logContractEvent("client", id, `Document signé joint : ${file.name}`, staff);
  await audit("landlord_contract_saved", staff.userId, "landlords", { landlord_id: landlord.id, contract_id: id, status: values.status });
  finish(id, existing ? "updated" : "created");
}

// Ends a contract in force; the reason is mandatory and kept with the contract.
export async function endClientContractAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlords.manage", "client-contracts");
  const contract = await contractOf(text(formData, "id"));
  if (!contract) return { error: "Contrat introuvable." };
  if (contract.status !== "active") return { error: "Seul un contrat en vigueur peut être terminé." };
  const reason = text(formData, "reason");
  if (reason.length < 3) return { error: "Le motif de fin est obligatoire.", fieldErrors: { reason: "Le motif de fin est obligatoire." }, values: formValues(formData) };

  const today = todayInTunis();
  const endDate = today < contract.start_date ? contract.start_date : today;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("landlord_contracts").update({ status: "ended", end_date: endDate, end_reason: reason } as never).eq("id", contract.id).eq("status", "active");
  if (error) return { error: "Impossible de terminer le contrat. Vérifie que la migration 202611240001 est appliquée.", values: formValues(formData) };
  await logContractEvent("client", contract.id, `Contrat terminé : ${reason}`, staff);
  await audit("landlord_contract_saved", staff.userId, "landlords", { landlord_id: contract.landlord_id, contract_id: contract.id, status: "ended" });
  finish(contract.id, "updated");
}

// Adds or replaces the signed document (not on an ended contract).
export async function replaceClientContractDocumentAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlords.manage", "client-contracts");
  const contract = await contractOf(text(formData, "id"));
  if (!contract) return { error: "Contrat introuvable." };
  if (contract.status === "ended" || contract.status === "cancelled") return { error: "Un contrat terminé est conservé en lecture seule." };
  const file = contractFile(formData);
  const fileError = file ? validateContractDocument(file) : "Sélectionne un PDF, JPG, PNG ou WebP de 10 Mo maximum.";
  if (!file || fileError) return { error: fileError ?? "Fichier invalide.", fieldErrors: { document: fileError ?? "Fichier invalide." } };

  let path: string;
  try {
    path = await uploadContractDocument("nestora", contract.landlord_id, file);
  } catch {
    return { error: "Le document n’a pas pu être envoyé. Réessaie." };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("landlord_contracts").update({ document_path: path } as never).eq("id", contract.id);
  if (error) {
    await removeContractDocument(path);
    return { error: "Le document n’a pas pu être enregistré. Réessaie." };
  }
  await removeContractDocument(contract.document_path);
  await logContractEvent("client", contract.id, contract.document_path || contract.document_url ? `Document remplacé : ${file.name}` : `Document signé ajouté : ${file.name}`, staff);
  await audit("landlord_contract_saved", staff.userId, "landlords", { landlord_id: contract.landlord_id, contract_id: contract.id, document: "uploaded" });
  finish(contract.id, "updated");
}
