"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { formValues, type ActionState } from "@/lib/forms";
import { getListingMarkupPct } from "@/lib/catalog";
import { markedUpPrice } from "@/lib/catalog-shared";
import { contractFile, removeContractDocument, uploadContractDocument, validateContractDocument } from "@/lib/storage";
import { CONTRACT_STATUS_VALUES, nextStatementStep, type ContractStatus, type LandlordMode, type StatementStatus } from "@/lib/landlord-shared";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function contractStatus(value: string): ContractStatus {
  return (CONTRACT_STATUS_VALUES as readonly string[]).includes(value) ? (value as ContractStatus) : "draft";
}

// A contract can only be "En vigueur" once its signed document is uploaded.
const DOCUMENT_REQUIRED = "Joins le contrat signé (PDF ou photo) pour le mettre « En vigueur ».";

function documentError(file: File | null, status: ContractStatus) {
  if (file) return validateContractDocument(file);
  return status === "active" ? DOCUMENT_REQUIRED : null;
}

async function landlordOf(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("landlords").select("id, management_mode").eq("id", id).maybeSingle();
  return data as { id: string; management_mode: LandlordMode } | null;
}

// Team pages that list every client send return_to (e.g. /finance-direct?month=2026-11) to come back to them.
function returnPath(formData: FormData, fallback: string) {
  const target = text(formData, "return_to");
  return target.startsWith("/") && !target.startsWith("//") ? target : fallback;
}

function withParam(path: string, key: string, value: string) {
  const url = new URL(path, "http://local");
  url.searchParams.set(key, value);
  return `${url.pathname}${url.search}`;
}

function done(landlordId: string, page: "contracts" | "finances", saved: string, formData?: FormData): never {
  revalidatePath("/", "layout");
  const fallback = landlordId ? `/landlords/${landlordId}/${page}` : "/landlords";
  redirect(withParam(formData ? returnPath(formData, fallback) : fallback, "saved", saved));
}

// ---------------------------------------------------------------------------
// Contrat client ↔ Nestora
// ---------------------------------------------------------------------------
export async function createLandlordContractAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlords.manage", "landlords");
  const landlord = await landlordOf(text(formData, "landlord_id"));
  if (!landlord) return { error: "Client introuvable." };

  const values = {
    start_date: text(formData, "start_date"),
    end_date: text(formData, "end_date") || null,
    status: contractStatus(text(formData, "status")),
    signed_on: text(formData, "signed_on") || null,
    notes: text(formData, "notes"),
    // The single Nestora percentage (Réglages), kept as signed.
    commission_rate: await getListingMarkupPct(),
  };
  const fieldErrors: Record<string, string> = {};
  if (!DATE.test(values.start_date)) fieldErrors.start_date = "Date de début obligatoire.";
  if (values.end_date && (!DATE.test(values.end_date) || values.end_date < values.start_date)) fieldErrors.end_date = "La fin doit être après le début.";
  if (values.signed_on && !DATE.test(values.signed_on)) fieldErrors.signed_on = "Date invalide.";
  const file = contractFile(formData);
  const fileError = documentError(file, values.status);
  if (fileError) fieldErrors.document = fileError;
  if (Object.keys(fieldErrors).length) return { error: "Corrige les champs signalés.", fieldErrors, values: formValues(formData) };

  let documentPath: string | null = null;
  try {
    if (file) documentPath = await uploadContractDocument("nestora", landlord.id, file);
  } catch {
    return { error: "Le document n’a pas pu être envoyé. Vérifie que la migration 202611090010 est appliquée et réessaie.", values: formValues(formData) };
  }

  const supabase = await createSupabaseServerClient();
  // One contract in force per client: the previous one ends when a new one becomes active.
  if (values.status === "active") {
    await supabase.from("landlord_contracts").update({ status: "ended" } as never).eq("landlord_id", landlord.id).eq("status", "active");
  }
  const { data, error } = await supabase.from("landlord_contracts")
    .insert({ ...values, document_path: documentPath, landlord_id: landlord.id, management_mode: landlord.management_mode, created_by: staff.userId } as never)
    .select("id").single();
  if (error || !data) {
    await removeContractDocument(documentPath);
    return { error: "Création du contrat impossible. Vérifie que les migrations 202611090006 et 202611090010 sont appliquées.", values: formValues(formData) };
  }

  await audit("landlord_contract_saved", staff.userId, "landlords", { landlord_id: landlord.id, contract_id: (data as { id: string }).id, status: values.status });
  done(landlord.id, "contracts", "created");
}

export async function updateLandlordContractStatusAction(formData: FormData) {
  const staff = await requirePermission("landlords.manage", "landlords");
  const landlordId = text(formData, "landlord_id");
  const id = text(formData, "id");
  const status = contractStatus(text(formData, "status"));
  const supabase = await createSupabaseServerClient();
  if (status === "active" && !(await hasDocument("landlord_contracts", id))) missingDocument(landlordId, formData);
  if (status === "active") {
    await supabase.from("landlord_contracts").update({ status: "ended" } as never).eq("landlord_id", landlordId).eq("status", "active").neq("id", id);
  }
  await supabase.from("landlord_contracts").update({ status } as never).eq("id", id).eq("landlord_id", landlordId);
  await audit("landlord_contract_saved", staff.userId, "landlords", { landlord_id: landlordId, contract_id: id, status });
  done(landlordId, "contracts", "updated", formData);
}

// ---------------------------------------------------------------------------
// Contrats avec les étudiants (baux)
// ---------------------------------------------------------------------------
export async function createLeaseContractAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const staff = await requirePermission("landlords.manage", "landlords");
  const landlord = await landlordOf(text(formData, "landlord_id"));
  if (!landlord) return { error: "Client introuvable." };
  const fail = (error: string, fieldErrors?: Record<string, string>) => ({ error, fieldErrors, values: formValues(formData) });

  const supabase = await createSupabaseServerClient();
  const caseId = text(formData, "rental_case_id");
  let studentId: string | null = null;
  let studentName = text(formData, "student_name");
  let studentPhone = text(formData, "student_phone");
  let listingId = text(formData, "listing_id");

  // Linked to a rental case: the student and the house come from the case; empty fields are filled in.
  if (caseId) {
    const { data } = await supabase.from("rental_cases").select("listing_id, student_id, student_name").eq("id", caseId).maybeSingle();
    const rentalCase = data as { listing_id: string | null; student_id: string | null; student_name: string } | null;
    if (!rentalCase) return fail("Dossier de location introuvable.", { rental_case_id: "Dossier introuvable." });
    studentId = rentalCase.student_id;
    listingId = rentalCase.listing_id ?? listingId;
    studentName ||= rentalCase.student_name;
    if (!studentPhone && studentId) {
      const { data: profile } = await getSupabaseAdmin().from("student_profiles").select("phone_country_code, phone_number").eq("user_id", studentId).maybeSingle();
      const p = profile as { phone_country_code: string; phone_number: string } | null;
      if (p) studentPhone = `${p.phone_country_code} ${p.phone_number}`;
    }
  }

  const values = {
    listing_id: listingId,
    rental_case_id: caseId || null,
    student_id: studentId,
    student_name: studentName,
    student_phone: studentPhone,
    // Rent entered = owner's share; the student pays it + the Nestora percentage (Réglages).
    owner_rent_tnd: Number(text(formData, "owner_rent_tnd")),
    monthly_rent_tnd: 0,
    deposit_tnd: Number(text(formData, "deposit_tnd") || 0),
    start_date: text(formData, "start_date"),
    end_date: text(formData, "end_date"),
    status: contractStatus(text(formData, "status")),
    signed_on: text(formData, "signed_on") || null,
    notes: text(formData, "notes"),
  };

  const fieldErrors: Record<string, string> = {};
  if (!values.listing_id) fieldErrors.listing_id = "Choisis la maison.";
  if (values.student_name.length < 2) fieldErrors.student_name = "Nom de l’étudiant obligatoire.";
  if (values.student_phone.replace(/\D/g, "").length < 8) fieldErrors.student_phone = "Numéro invalide (8 chiffres minimum).";
  if (!Number.isInteger(values.owner_rent_tnd) || values.owner_rent_tnd <= 0) fieldErrors.owner_rent_tnd = "Loyer saisi en TND (nombre entier).";
  else values.monthly_rent_tnd = markedUpPrice(values.owner_rent_tnd, await getListingMarkupPct());
  if (!Number.isInteger(values.deposit_tnd) || values.deposit_tnd < 0) fieldErrors.deposit_tnd = "Caution en TND (0 si aucune).";
  if (!DATE.test(values.start_date)) fieldErrors.start_date = "Date d’entrée obligatoire.";
  if (!DATE.test(values.end_date) || values.end_date < values.start_date) fieldErrors.end_date = "La fin doit être après l’entrée.";
  if (values.signed_on && !DATE.test(values.signed_on)) fieldErrors.signed_on = "Date invalide.";
  const file = contractFile(formData);
  const fileError = documentError(file, values.status);
  if (fileError) fieldErrors.document = fileError;
  if (Object.keys(fieldErrors).length) return fail("Corrige les champs signalés.", fieldErrors);

  let documentPath: string | null = null;
  try {
    if (file) documentPath = await uploadContractDocument("students", landlord.id, file);
  } catch {
    return fail("Le document n’a pas pu être envoyé. Vérifie que la migration 202611090010 est appliquée et réessaie.");
  }

  const { data, error } = await supabase.from("lease_contracts")
    .insert({ ...values, document_path: documentPath, landlord_id: landlord.id, collected_by: landlord.management_mode, created_by: staff.userId } as never)
    .select("id").single();
  if (error || !data) {
    await removeContractDocument(documentPath);
    return fail(error?.message.includes("listing_not_owned") ? "Cette maison n’appartient pas à ce client." : "Création du contrat impossible. Vérifie que la migration 202611090006 est appliquée.");
  }

  await audit("lease_contract_saved", staff.userId, "landlords", { landlord_id: landlord.id, lease_id: (data as { id: string }).id, status: values.status });
  done(landlord.id, "contracts", "created");
}

export async function updateLeaseStatusAction(formData: FormData) {
  const staff = await requirePermission("landlords.manage", "landlords");
  const landlordId = text(formData, "landlord_id");
  const id = text(formData, "id");
  const status = contractStatus(text(formData, "status"));
  const supabase = await createSupabaseServerClient();
  if (status === "active" && !(await hasDocument("lease_contracts", id))) missingDocument(landlordId, formData);
  await supabase.from("lease_contracts").update({ status } as never).eq("id", id).eq("landlord_id", landlordId);
  await audit("lease_contract_saved", staff.userId, "landlords", { landlord_id: landlordId, lease_id: id, status });
  done(landlordId, "contracts", "updated", formData);
}

// ---------------------------------------------------------------------------
// Documents signés
// ---------------------------------------------------------------------------
type ContractTable = "landlord_contracts" | "lease_contracts";

async function hasDocument(table: ContractTable, id: string) {
  const { data } = await (await createSupabaseServerClient()).from(table).select("*").eq("id", id).maybeSingle();
  const row = data as { document_path?: string | null; document_url?: string | null } | null;
  return Boolean(row?.document_path || row?.document_url);
}

function missingDocument(landlordId: string, formData: FormData): never {
  redirect(withParam(returnPath(formData, `/landlords/${landlordId}/contracts`), "error", "document"));
}

// Attaches (or replaces) the signed document of an existing contract.
export async function uploadContractDocumentAction(formData: FormData) {
  const staff = await requirePermission("landlords.manage", "landlords");
  const landlordId = text(formData, "landlord_id");
  const id = text(formData, "id");
  const table: ContractTable = text(formData, "kind") === "lease" ? "lease_contracts" : "landlord_contracts";
  const back = returnPath(formData, `/landlords/${landlordId}/contracts`);
  const file = contractFile(formData);
  if (!file || validateContractDocument(file)) redirect(withParam(back, "error", "file"));

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from(table).select("*").eq("id", id).eq("landlord_id", landlordId).maybeSingle();
  const row = data as { document_path?: string | null } | null;
  if (!row) redirect(withParam(back, "error", "file"));

  let path: string;
  try {
    path = await uploadContractDocument(table === "lease_contracts" ? "students" : "nestora", landlordId, file);
  } catch {
    redirect(withParam(back, "error", "upload"));
  }
  const { error } = await supabase.from(table).update({ document_path: path } as never).eq("id", id).eq("landlord_id", landlordId);
  if (error) {
    await removeContractDocument(path);
    redirect(withParam(back, "error", "upload"));
  }
  await removeContractDocument(row.document_path ?? null);
  await audit(table === "lease_contracts" ? "lease_contract_saved" : "landlord_contract_saved", staff.userId, "landlords", { landlord_id: landlordId, contract_id: id, document: "uploaded" });
  done(landlordId, "contracts", "updated", formData);
}

// ---------------------------------------------------------------------------
// Finances
// ---------------------------------------------------------------------------
// landlord_id empty = every client (pages Finances of the team).
export async function generateStatementsAction(formData: FormData) {
  const staff = await requirePermission("landlord_finance.manage", "landlords");
  const landlordId = text(formData, "landlord_id");
  const month = text(formData, "month");
  const back = returnPath(formData, landlordId ? `/landlords/${landlordId}/finances` : "/finance-direct");
  if (!/^\d{4}-\d{2}$/.test(month)) redirect(withParam(back, "error", "month"));
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("staff_generate_landlord_statements", { p_month: `${month}-01`, p_landlord_id: landlordId || null } as never);
  if (error) redirect(withParam(back, "error", "generate"));
  await audit("landlord_statements_generated", staff.userId, "landlords", { landlord_id: landlordId || "all", month, created: data });
  revalidatePath("/", "layout");
  redirect(withParam(withParam(back, "generated", String(Number(data ?? 0))), "month", month));
}

// Opens the contracts page of the chosen client (the student-contract form lives there).
export async function openLandlordContractsAction(formData: FormData) {
  await requirePermission("landlords.manage", "landlords");
  const id = text(formData, "landlord_id");
  redirect(id ? `/landlords/${id}/contracts#nouveau-contrat-etudiant` : "/student-contracts");
}

// Moves a line one step forward (see nextStatementStep): commission received, rent collected, payout done.
export async function advanceStatementAction(formData: FormData) {
  const staff = await requirePermission("landlord_finance.manage", "landlords");
  const landlordId = text(formData, "landlord_id");
  const id = text(formData, "id");
  const reference = text(formData, "payment_reference") || null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("landlord_statements").select("management_mode, status").eq("id", id).eq("landlord_id", landlordId).maybeSingle();
  const row = data as { management_mode: LandlordMode; status: StatementStatus } | null;
  const step = row ? nextStatementStep(row.management_mode, row.status) : null;
  if (!row || !step) done(landlordId, "finances", "updated", formData);

  const now = new Date().toISOString();
  const changes: Record<string, string | null> = { status: step.to };
  if (step.to === "collected") changes.collected_at = now;
  if (step.to === "settled") changes.settled_at = now;
  if (reference) changes.payment_reference = reference;
  await supabase.from("landlord_statements").update(changes as never).eq("id", id).eq("status", row.status);
  await audit("landlord_statement_updated", staff.userId, "landlords", { landlord_id: landlordId, statement_id: id, status: step.to });
  done(landlordId, "finances", "updated", formData);
}
