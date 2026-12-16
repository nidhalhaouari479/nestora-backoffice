"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { formValues, type ActionState } from "@/lib/forms";
import { logContractEvent } from "@/lib/contract-events";
import { contractFile, removeContractDocument, uploadContractDocument, validateContractDocument } from "@/lib/storage";
import { casesWithVerifiedPayment, loadHouseFacts, loadMoveIn } from "@/lib/move-in";
import {
  CONDITION_VALUES, EQUIPMENT_VALUES, REMARK_LIMITS, emptyMoveIn, moveInChecks,
  type ConditionItem, type EquipmentItem, type HouseCheck, type MoveIn, type Remark,
} from "@/lib/move-in-shared";

// Contrat & emménagement: every step is saved on lease_move_ins (one row per student lease).

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const MISSING_TABLE = "Emménagement indisponible : applique la migration 202611240001_contracts_history_move_in.sql.";

type Lease = { id: string; reference: string; landlord_id: string; listing_id: string; rental_case_id: string | null; status: string; document_path: string | null; document_url: string | null; signed_on: string | null };

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function flag(formData: FormData, key: string) {
  return formData.get(key) !== null;
}

function back(leaseId: string, saved = "updated"): never {
  revalidatePath("/", "layout");
  redirect(`/student-contracts/move-in?id=${leaseId}&saved=${saved}`);
}

const frDate = (date: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

// Lease + its move-in (created with the defaults on first use). A completed move-in is read-only.
async function context(formData: FormData) {
  const staff = await requirePermission("landlords.manage", "student-contracts");
  const supabase = await createSupabaseServerClient();
  const leaseId = text(formData, "lease_id");
  const { data } = await supabase.from("lease_contracts").select("id, reference, landlord_id, listing_id, rental_case_id, status, document_path, document_url, signed_on").eq("id", leaseId).maybeSingle();
  const lease = data as Lease | null;
  if (!lease) return { error: "Contrat étudiant introuvable." as const };
  if (lease.status === "cancelled" || lease.status === "ended") return { error: "Ce contrat est annulé ou terminé : l’emménagement n’est plus modifiable." as const };

  let moveIn = await loadMoveIn(supabase, lease.id);
  if (!moveIn) {
    const fresh = emptyMoveIn(lease.id);
    const { error } = await supabase.from("lease_move_ins").insert({
      lease_contract_id: lease.id, condition_items: fresh.condition_items, equipment_items: fresh.equipment_items, created_by: staff.userId,
    } as never);
    if (error) return { error: MISSING_TABLE };
    moveIn = fresh;
  }
  if (moveIn.completed_at) return { error: "Emménagement terminé : le dossier est en lecture seule." as const };
  return { staff, supabase, lease, moveIn };
}

async function update(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, leaseId: string, changes: Partial<Record<keyof MoveIn, unknown>>) {
  const { error } = await supabase.from("lease_move_ins").update(changes as never).eq("lease_contract_id", leaseId).is("completed_at", null);
  return error;
}

// ---------------------------------------------------------------------------
// 1. Préparation du contrat
// ---------------------------------------------------------------------------
export async function uploadDraftContractAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await context(formData);
  if ("error" in ctx) return { error: ctx.error };
  const file = contractFile(formData);
  if (!file || file.type !== "application/pdf") return { error: "Sélectionne un fichier PDF.", fieldErrors: { draft: "Sélectionne un fichier PDF." } };
  const fileError = validateContractDocument(file);
  if (fileError) return { error: fileError, fieldErrors: { draft: fileError } };

  let path: string;
  try {
    path = await uploadContractDocument("students", ctx.lease.landlord_id, file);
  } catch {
    return { error: "Le document n’a pas pu être envoyé. Réessaie." };
  }
  const documents = [...ctx.moveIn.draft_documents, { path, name: file.name, at: new Date().toISOString() }];
  const error = await update(ctx.supabase, ctx.lease.id, { draft_documents: documents, doc_ready: true });
  if (error) {
    await removeContractDocument(path);
    return { error: "Le document n’a pas pu être enregistré. Réessaie." };
  }
  await logContractEvent("lease", ctx.lease.id, `Version ${documents.length} du contrat ajoutée : ${file.name}`, ctx.staff);
  back(ctx.lease.id);
}

export async function toggleContractReadyAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await context(formData);
  if ("error" in ctx) return { error: ctx.error };
  const ready = !ctx.moveIn.doc_ready;
  if (ready && ctx.moveIn.draft_documents.length === 0) return { error: "Ajoute d’abord le PDF de préparation du contrat." };
  const error = await update(ctx.supabase, ctx.lease.id, { doc_ready: ready });
  if (error) return { error: "Enregistrement impossible. Réessaie." };
  await logContractEvent("lease", ctx.lease.id, ready ? "Contrat marqué prêt pour signature" : "Contrat à corriger avant signature", ctx.staff);
  back(ctx.lease.id);
}

// ---------------------------------------------------------------------------
// 2. Rendez-vous d'emménagement (intent = save | confirm)
// ---------------------------------------------------------------------------
export async function saveAppointmentAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await context(formData);
  if ("error" in ctx) return { error: ctx.error };
  const fail = (error: string, fieldErrors?: Record<string, string>): ActionState => ({ error, fieldErrors, values: formValues(formData) });
  if (ctx.moveIn.confirmed_at) return fail("Rendez-vous déjà confirmé : utilise « Reprogrammer » pour le changer.");

  const values = {
    appointment_date: text(formData, "appointment_date") || null,
    appointment_time: text(formData, "appointment_time") || null,
    staff_id: text(formData, "staff_id") || null,
    place: text(formData, "place"),
    student_agreed: flag(formData, "student_agreed"),
    landlord_agreed: flag(formData, "landlord_agreed"),
    payment_verified: flag(formData, "payment_verified"),
    first_proposed_date: ctx.moveIn.first_proposed_date,
  };
  const fieldErrors: Record<string, string> = {};
  if (values.appointment_date && !DATE.test(values.appointment_date)) fieldErrors.appointment_date = "Date invalide.";
  if (values.appointment_time && !TIME.test(values.appointment_time)) fieldErrors.appointment_time = "Heure invalide.";
  if (Object.keys(fieldErrors).length) return fail("Corrige les champs signalés.", fieldErrors);
  if (!values.first_proposed_date && values.appointment_date) values.first_proposed_date = values.appointment_date;

  const confirm = text(formData, "intent") === "confirm";
  if (confirm) {
    const paid = ctx.lease.rental_case_id ? (await casesWithVerifiedPayment(getSupabaseAdmin(), [ctx.lease.rental_case_id])).has(ctx.lease.rental_case_id) : false;
    if (!paid && !values.payment_verified) return fail("La réservation et le paiement doivent être vérifiés avant de confirmer.", { payment_verified: "À vérifier avant de confirmer." });
    if (!values.appointment_date) fieldErrors.appointment_date = "Date obligatoire.";
    if (!values.appointment_time) fieldErrors.appointment_time = "Heure obligatoire.";
    if (!values.staff_id) fieldErrors.staff_id = "Choisis le responsable.";
    if (values.place.length < 3) fieldErrors.place = "Lieu précis obligatoire.";
    if (!values.student_agreed || !values.landlord_agreed) fieldErrors.agreements = "L’étudiant et le propriétaire doivent avoir accepté la date et l’heure.";
    if (Object.keys(fieldErrors).length) return fail("Rendez-vous incomplet.", fieldErrors);

    // Same responsible, same day and hour on another confirmed (not finished) move-in = conflict.
    const { data: clash } = await ctx.supabase.from("lease_move_ins").select("lease_contract_id, lease_contracts(reference)")
      .eq("staff_id", values.staff_id as string).eq("appointment_date", values.appointment_date as string).eq("appointment_time", values.appointment_time as string)
      .not("confirmed_at", "is", null).is("completed_at", null).neq("lease_contract_id", ctx.lease.id).limit(1);
    const other = (clash ?? [])[0] as unknown as { lease_contracts: { reference: string } | null } | undefined;
    if (other) return fail(`Conflit de planning : ce responsable a déjà un rendez-vous à cette heure (${other.lease_contracts?.reference ?? "autre contrat"}).`, { appointment_time: "Créneau déjà pris." });
  }

  const error = await update(ctx.supabase, ctx.lease.id, { ...values, confirmed_at: confirm ? new Date().toISOString() : null });
  if (error) return fail("Enregistrement impossible. Réessaie.");
  if (confirm) {
    await logContractEvent("lease", ctx.lease.id, `Rendez-vous unique confirmé : ${frDate(values.appointment_date as string)} à ${values.appointment_time} · étudiant et propriétaire`, ctx.staff);
  } else if (values.appointment_date && values.appointment_date !== ctx.moveIn.appointment_date) {
    await logContractEvent("lease", ctx.lease.id, `Date proposée : ${frDate(values.appointment_date)}${values.appointment_time ? ` à ${values.appointment_time}` : ""}`, ctx.staff);
  }
  back(ctx.lease.id);
}

// New date after confirmation: both parties must agree again; the old one stays in the history.
export async function rescheduleAppointmentAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await context(formData);
  if ("error" in ctx) return { error: ctx.error };
  const date = text(formData, "new_date");
  const time = text(formData, "new_time");
  const reason = text(formData, "reason");
  if (!DATE.test(date) || !TIME.test(time) || reason.length < 3) {
    return { error: "Indique une nouvelle date, une heure et un motif.", values: formValues(formData) };
  }
  const before = ctx.moveIn.appointment_date ? `${frDate(ctx.moveIn.appointment_date)} ${ctx.moveIn.appointment_time ?? ""}`.trim() : "aucune date";
  const error = await update(ctx.supabase, ctx.lease.id, {
    appointment_date: date, appointment_time: time, confirmed_at: null, student_agreed: false, landlord_agreed: false,
    first_proposed_date: ctx.moveIn.first_proposed_date ?? ctx.moveIn.appointment_date ?? date,
  });
  if (error) return { error: "Enregistrement impossible. Réessaie.", values: formValues(formData) };
  // New date = new proposal to the student (ignored before migration 202612080030).
  await update(ctx.supabase, ctx.lease.id, { arrival_proposed_at: new Date().toISOString(), arrival_decision: null, arrival_decision_at: null, arrival_alternative: null, arrival_note: null });
  await logContractEvent("lease", ctx.lease.id, `Rendez-vous à reconfirmer : ${before} → ${frDate(date)} ${time} ; motif : ${reason}`, ctx.staff);
  back(ctx.lease.id);
}

// ---------------------------------------------------------------------------
// 3. Sur place + 4. Clôture (intent = save | complete)
// ---------------------------------------------------------------------------
function parseJson<T>(value: string): T[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveOnSiteAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await context(formData);
  if ("error" in ctx) return { error: ctx.error };
  if (!ctx.moveIn.confirmed_at) return { error: "Confirme d’abord le rendez-vous : la signature et l’inspection se font le jour même." };

  const condition: ConditionItem[] = parseJson<ConditionItem>(text(formData, "condition_json")).map((item) => ({
    label: String(item.label ?? "").trim().slice(0, 120),
    value: (CONDITION_VALUES as readonly string[]).includes(item.value) ? item.value : "",
    note: String(item.note ?? "").trim().slice(0, 300),
  })).filter((item) => item.label);
  const equipment: EquipmentItem[] = parseJson<EquipmentItem>(text(formData, "equipment_json")).map((item) => ({
    label: String(item.label ?? "").trim().slice(0, 120),
    qty: Math.max(0, Math.min(99, Math.trunc(Number(item.qty) || 0))),
    condition: (EQUIPMENT_VALUES as readonly string[]).includes(item.condition) ? item.condition : "",
    note: String(item.note ?? "").trim().slice(0, 300),
  }));
  const keys = Number(text(formData, "keys_count") || 0);
  if (!Number.isInteger(keys) || keys < 0 || keys > 30) return { error: "Nombre de clés entre 0 et 30.", fieldErrors: { keys_count: "Entre 0 et 30." } };

  // House information: rebuilt from the current house sheet, only the ticks come from the form.
  const houseFacts = await loadHouseFacts(ctx.supabase, ctx.lease.listing_id);
  const ticked = new Set(parseJson<{ key: string }>(text(formData, "house_checks_json")).map((item) => String(item.key ?? "")));
  const houseChecks: HouseCheck[] = houseFacts.map((fact) => ({ key: fact.key, label: fact.label, value: fact.value, checked: ticked.has(fact.key) }));
  const remarks: Remark[] = parseJson<Remark>(text(formData, "remarks_json"))
    .map((item) => ({ label: String(item.label ?? "").trim(), value: String(item.value ?? "").trim() }))
    .filter((item) => item.label || item.value);
  if (remarks.length > REMARK_LIMITS.rows) return { error: `${REMARK_LIMITS.rows} remarques maximum.`, fieldErrors: { remarks: "Trop de lignes." } };
  if (remarks.some((item) => !item.label || !item.value)) return { error: "Chaque remarque doit avoir un titre et un contenu.", fieldErrors: { remarks: "Titre et contenu obligatoires." } };
  if (remarks.some((item) => item.label.length > REMARK_LIMITS.label || item.value.length > REMARK_LIMITS.value)) {
    return { error: `Remarque : titre ${REMARK_LIMITS.label} caractères maximum, contenu ${REMARK_LIMITS.value}.`, fieldErrors: { remarks: "Texte trop long." } };
  }

  // Signed contract (PDF) → the lease document; photos (images) → listed on the move-in.
  const signed = contractFile(formData, "signed_document");
  if (signed && (signed.type !== "application/pdf" || validateContractDocument(signed))) return { error: "Le contrat signé doit être un PDF de 10 Mo maximum.", fieldErrors: { signed_document: "PDF de 10 Mo maximum." } };
  const photos = formData.getAll("photos").filter((item): item is File => item instanceof File && item.size > 0);
  const badPhoto = photos.find((photo) => !photo.type.startsWith("image/") || validateContractDocument(photo));
  if (badPhoto) return { error: `Photo refusée (${badPhoto.name}) : JPG, PNG ou WebP de 10 Mo maximum.`, fieldErrors: { photos: "JPG, PNG ou WebP · 10 Mo max." } };

  const uploaded: string[] = [];
  let signedPath: string | null = null;
  try {
    if (signed) signedPath = await uploadContractDocument("students", ctx.lease.landlord_id, signed);
    for (const photo of photos) uploaded.push(await uploadContractDocument("students", ctx.lease.landlord_id, photo));
  } catch {
    await Promise.all([signedPath, ...uploaded].map((path) => removeContractDocument(path)));
    return { error: "Un fichier n’a pas pu être envoyé. Réessaie." };
  }

  const next: MoveIn = {
    ...ctx.moveIn,
    student_signed: flag(formData, "student_signed"),
    landlord_signed: flag(formData, "landlord_signed"),
    condition_items: condition.length ? condition : ctx.moveIn.condition_items,
    equipment_items: equipment,
    photo_paths: [...ctx.moveIn.photo_paths, ...uploaded],
    notes: text(formData, "notes").slice(0, 2000),
    student_inspection_ack: flag(formData, "student_inspection_ack"),
    staff_inspection_ack: flag(formData, "staff_inspection_ack"),
    keys_count: keys,
    keys_ack: flag(formData, "keys_ack"),
    // Kept undefined before migration 202612150002 (columns missing).
    house_checks: ctx.moveIn.house_checks !== undefined ? houseChecks : undefined,
    remarks: ctx.moveIn.remarks !== undefined ? remarks : undefined,
  };

  const complete = text(formData, "intent") === "complete";
  if (complete) {
    const paid = ctx.lease.rental_case_id ? (await casesWithVerifiedPayment(getSupabaseAdmin(), [ctx.lease.rental_case_id])).has(ctx.lease.rental_case_id) : false;
    const missing = moveInChecks(next, { paymentOk: paid || next.payment_verified, signedDocument: Boolean(signedPath || ctx.lease.document_path || ctx.lease.document_url), houseFacts }).filter(([, ok]) => !ok);
    if (missing.length) {
      // Keep what was entered, then explain what blocks the closing.
      const saveError = await saveOnSite(ctx, next, signedPath);
      if (!saveError && signed) await logContractEvent("lease", ctx.lease.id, `Contrat signé ajouté : ${signed.name}`, ctx.staff);
      return { error: `Clôture impossible : « ${missing[0][0]} » reste à compléter. Les saisies ont été enregistrées.` };
    }
  }

  const error = await saveOnSite(ctx, next, signedPath);
  if (error) {
    await Promise.all([signedPath, ...uploaded].map((path) => removeContractDocument(path)));
    return { error };
  }
  if (signed) await logContractEvent("lease", ctx.lease.id, `Contrat signé ajouté : ${signed.name}`, ctx.staff);
  if (uploaded.length) await logContractEvent("lease", ctx.lease.id, `${uploaded.length} photo(s) d’inspection ajoutée(s)`, ctx.staff);

  if (!complete) back(ctx.lease.id);

  // Closing: the move-in is finished and the lease becomes « En vigueur ».
  const now = new Date().toISOString();
  const closed = await update(ctx.supabase, ctx.lease.id, { completed_at: now });
  if (closed) return { error: "Clôture impossible. Réessaie." };
  await ctx.supabase.from("lease_contracts").update({ status: "active", signed_on: ctx.lease.signed_on ?? ctx.moveIn.appointment_date } as never).eq("id", ctx.lease.id);
  await logContractEvent("lease", ctx.lease.id, "Rendez-vous terminé : contrat signé, état des lieux, inventaire et clés validés · contrat activé", ctx.staff);
  await audit("lease_contract_saved", ctx.staff.userId, "landlords", { landlord_id: ctx.lease.landlord_id, lease_id: ctx.lease.id, status: "active", move_in: "completed" });
  back(ctx.lease.id, "movein");
}

type Ctx = Exclude<Awaited<ReturnType<typeof context>>, { error: string }>;

async function saveOnSite(ctx: Ctx, next: MoveIn, signedPath: string | null): Promise<string | null> {
  const error = await update(ctx.supabase, ctx.lease.id, {
    student_signed: next.student_signed, landlord_signed: next.landlord_signed, condition_items: next.condition_items, equipment_items: next.equipment_items,
    photo_paths: next.photo_paths, notes: next.notes, student_inspection_ack: next.student_inspection_ack, staff_inspection_ack: next.staff_inspection_ack,
    keys_count: next.keys_count, keys_ack: next.keys_ack,
    ...(next.house_checks !== undefined ? { house_checks: next.house_checks, remarks: next.remarks ?? [] } : {}),
  });
  if (error) return "Enregistrement impossible. Réessaie.";
  if (signedPath) {
    const { error: leaseError } = await ctx.supabase.from("lease_contracts").update({ document_path: signedPath } as never).eq("id", ctx.lease.id);
    if (leaseError) return "Le contrat signé n’a pas pu être enregistré. Réessaie.";
    await removeContractDocument(ctx.lease.document_path);
    ctx.lease.document_path = signedPath;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Parcours étudiant (app AlmaDwell) — migration 202612080030_move_in_journey.sql
// ---------------------------------------------------------------------------
const JOURNEY_MISSING = "Parcours étudiant indisponible : applique la migration 202612080030_move_in_journey.sql.";

function journeyError(error: { code?: string; message?: string } | null) {
  if (!error) return null;
  return error.code === "42703" || error.code === "PGRST204" || /column/i.test(error.message ?? "") ? JOURNEY_MISSING : "Enregistrement impossible. Réessaie.";
}

// Étape 02 : la dernière version PDF du contrat devient consultable par l'étudiant, qui doit la confirmer.
export async function shareContractVersionAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await context(formData);
  if ("error" in ctx) return { error: ctx.error };
  const version = ctx.moveIn.draft_documents.length;
  if (version === 0) return { error: "Ajoute d’abord le PDF du contrat (étape 1)." };
  if ((ctx.moveIn.contract_version ?? 0) === version && !ctx.moveIn.correction_message) return { error: `La version ${version} est déjà à disposition de l’étudiant. Ajoute une nouvelle version pour la remplacer.` };
  const error = journeyError(await update(ctx.supabase, ctx.lease.id, {
    contract_version: version, contract_shared_at: new Date().toISOString(), contract_decision: null, contract_decision_version: null,
    contract_decision_at: null, contract_change_request: null, contract_approved_at: null, correction_message: null, correction_at: null,
  }));
  if (error) return { error };
  await logContractEvent("lease", ctx.lease.id, `Version ${version} du contrat mise à disposition de l’étudiant`, ctx.staff);
  back(ctx.lease.id);
}

// Étape 02 → 03 : l'étudiant a confirmé la version en cours ; l'équipe valide, le solde s'ouvre.
export async function approveStudentContractAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await context(formData);
  if ("error" in ctx) return { error: ctx.error };
  const m = ctx.moveIn;
  if (m.contract_approved_at) return { error: "Contrat déjà validé." };
  if (m.contract_decision !== "accepted" || m.contract_decision_version !== m.contract_version) {
    return { error: "L’étudiant doit d’abord confirmer la version en cours du contrat dans l’app." };
  }
  const error = journeyError(await update(ctx.supabase, ctx.lease.id, { contract_approved_at: new Date().toISOString(), doc_ready: true }));
  if (error) return { error };
  await logContractEvent("lease", ctx.lease.id, `Contrat validé (version ${m.contract_version}) · paiement du solde ouvert à l’étudiant`, ctx.staff);
  back(ctx.lease.id);
}

// Étape 02 : un élément du dossier est à corriger (message visible par l'étudiant).
export async function requestStudentCorrectionAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await context(formData);
  if ("error" in ctx) return { error: ctx.error };
  const message = text(formData, "message").slice(0, 1000);
  if (message.length < 5) return { error: "Décris la correction demandée.", fieldErrors: { message: "5 caractères minimum." }, values: formValues(formData) };
  const error = journeyError(await update(ctx.supabase, ctx.lease.id, {
    correction_message: message, correction_at: new Date().toISOString(), contract_decision: null, contract_approved_at: null,
  }));
  if (error) return { error, values: formValues(formData) };
  await logContractEvent("lease", ctx.lease.id, `Correction demandée à l’étudiant : ${message.slice(0, 300)}`, ctx.staff);
  back(ctx.lease.id);
}

// Étape 04 : la date enregistrée est proposée à l'étudiant, qui l'accepte ou la refuse dans l'app.
export async function proposeArrivalAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await context(formData);
  if ("error" in ctx) return { error: ctx.error };
  if (ctx.moveIn.confirmed_at) return { error: "Rendez-vous déjà confirmé : utilise « Reprogrammer »." };
  const date = text(formData, "proposal_date") || ctx.moveIn.appointment_date || "";
  if (!DATE.test(date)) return { error: "Choisis la date à proposer.", fieldErrors: { proposal_date: "Date obligatoire." }, values: formValues(formData) };
  const error = journeyError(await update(ctx.supabase, ctx.lease.id, {
    appointment_date: date, first_proposed_date: ctx.moveIn.first_proposed_date ?? date, arrival_proposed_at: new Date().toISOString(),
    arrival_decision: null, arrival_decision_at: null, arrival_alternative: null, arrival_note: null, student_agreed: false,
  }));
  if (error) return { error, values: formValues(formData) };
  await logContractEvent("lease", ctx.lease.id, `Date d’arrivée proposée à l’étudiant : ${frDate(date)}`, ctx.staff);
  back(ctx.lease.id);
}
