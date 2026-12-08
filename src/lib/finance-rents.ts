import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { LandlordMode } from "@/lib/landlord-shared";
import { round2, type RentStatus, type SplitStatus, type StudentDelayStatus, type StudentSubmissionStatus } from "@/lib/finance-shared";
import { studentNames } from "@/lib/finance";

// One line per student lease and month (landlord_statements), with the rent payments recorded on it
// (Loyers mensuels) and the transfers between AlmaDwell and the owner (Commissions & reversements).

export type RentPayment = {
  id: string; amount: number; paid_on: string; reference: string; source: string; kind: "verified" | "reported"; file_path: string | null;
  recorded_by_name: string | null; verified_at: string | null; verified_by_name: string | null; verification_reference: string | null;
};

export type Settlement = { id: string; kind: "payout" | "commission"; amount: number; paid_on: string; method: string; reference: string; recorded_by_name: string | null };

export type MonthLine = {
  id: string; month: string; due: string; mode: LandlordMode; rent: number; share: number; ownerNet: number; rate: number;
  leaseId: string; leaseRef: string; student: string; studentEmail: string | null; unit: string;
  landlordId: string; landlord: string; landlordRef: string; reminders: string[];
  payments: RentPayment[]; received: number; remaining: number; rentStatus: RentStatus;
  settlements: Settlement[]; settled: number; owed: number; balance: number; fullyPaid: boolean;
  scheduledOn: string | null; scheduledBy: string | null; settlementDue: string | null; dispute: string | null; splitStatus: SplitStatus;
};

type StatementRow = {
  id: string; month: string; due_date: string | null; management_mode: LandlordMode; rent_tnd: number; commission_rate: number; commission_tnd: number;
  net_to_landlord_tnd: number; reminder_dates: string[] | null; landlord_id: string; lease_contract_id: string;
  payout_scheduled_on: string | null; payout_scheduled_by_name: string | null; settlement_due_on: string | null; dispute_note: string | null;
  landlords: { full_name: string; reference: string } | null;
  lease_contracts: { reference: string; student_id: string | null; student_name: string; listings: { title: string; neighborhood: string | null } | null } | null;
};

export function rentStatus(rent: number, payments: RentPayment[], due: string, today: string): RentStatus {
  const received = payments.reduce((sum, payment) => sum + payment.amount, 0);
  if (received >= rent - 0.001) return payments.some((payment) => payment.kind === "reported") ? "reported" : "paid";
  if (received > 0) return "partial";
  return due < today ? "overdue" : "due";
}

export async function loadMonthLines(today: string): Promise<{ lines: MonthLine[]; missingTables: boolean }> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.from("landlord_statements")
    .select("id, month, due_date, management_mode, rent_tnd, commission_rate, commission_tnd, net_to_landlord_tnd, reminder_dates, landlord_id, lease_contract_id, payout_scheduled_on, payout_scheduled_by_name, settlement_due_on, dispute_note, landlords(full_name, reference), lease_contracts(reference, student_id, student_name, listings(title, neighborhood))")
    .order("month", { ascending: false }).limit(3000);
  if (error) return { lines: [], missingTables: true };
  const rows = (data ?? []) as unknown as StatementRow[];
  const ids = rows.map((row) => row.id);

  const [payments, settlements, names] = await Promise.all([
    ids.length ? admin.from("rent_payments").select("id, statement_id, amount_tnd, paid_on, reference, source, kind, file_path, recorded_by_name, verified_at, verified_by_name, verification_reference").in("statement_id", ids).order("paid_on") : { data: [], error: null },
    ids.length ? admin.from("landlord_settlements").select("id, statement_id, kind, amount_tnd, paid_on, method, reference, recorded_by_name").in("statement_id", ids).order("paid_on") : { data: [], error: null },
    studentNames(rows.map((row) => row.lease_contracts?.student_id ?? null)),
  ]);
  const byStatement = <T,>(list: (T & { statement_id: string })[]) => {
    const map = new Map<string, T[]>();
    for (const item of list) map.set(item.statement_id, [...(map.get(item.statement_id) ?? []), item]);
    return map;
  };
  const rentMap = byStatement(((payments.data ?? []) as (Omit<RentPayment, "amount"> & { statement_id: string; amount_tnd: number })[])
    .map((row) => ({ ...row, amount: Number(row.amount_tnd) })));
  const settleMap = byStatement(((settlements.data ?? []) as (Omit<Settlement, "amount"> & { statement_id: string; amount_tnd: number })[])
    .map((row) => ({ ...row, amount: Number(row.amount_tnd) })));

  const lines = rows.map((row): MonthLine => {
    const lease = row.lease_contracts;
    const due = row.due_date ?? `${row.month.slice(0, 8)}05`;
    const rent = Number(row.rent_tnd);
    const share = Number(row.commission_tnd);
    const ownerNet = Number(row.net_to_landlord_tnd);
    const linePayments = rentMap.get(row.id) ?? [];
    const received = round2(linePayments.reduce((sum, payment) => sum + payment.amount, 0));
    const lineSettlements = settleMap.get(row.id) ?? [];
    const settled = round2(lineSettlements.reduce((sum, item) => sum + item.amount, 0));
    const fullyPaid = received >= rent - 0.001;
    const owed = row.management_mode === "delegated" ? ownerNet : share;
    const balance = fullyPaid ? Math.max(0, round2(owed - settled)) : 0;
    const student = (lease?.student_id && names.get(lease.student_id)?.name) || lease?.student_name || "Étudiant";

    let splitStatus: SplitStatus;
    if (row.dispute_note) splitStatus = "disputed";
    else if (!fullyPaid) splitStatus = "waiting";
    else if (balance < 0.005) splitStatus = "paid";
    else if ((row.settlement_due_on ?? row.payout_scheduled_on ?? "9999") < today) splitStatus = "overdue";
    else if (row.payout_scheduled_on) splitStatus = "scheduled";
    else splitStatus = "due";

    return {
      id: row.id, month: row.month.slice(0, 7), due, mode: row.management_mode, rent, share, ownerNet, rate: Number(row.commission_rate),
      leaseId: row.lease_contract_id, leaseRef: lease?.reference ?? "—", student,
      studentEmail: (lease?.student_id && names.get(lease.student_id)?.email) || null,
      unit: lease?.listings ? `${lease.listings.title}${lease.listings.neighborhood ? ` · ${lease.listings.neighborhood}` : ""}` : "Maison",
      landlordId: row.landlord_id, landlord: row.landlords?.full_name ?? "Client", landlordRef: row.landlords?.reference ?? "",
      reminders: row.reminder_dates ?? [],
      payments: linePayments, received, remaining: Math.max(0, round2(rent - received)), rentStatus: rentStatus(rent, linePayments, due, today),
      settlements: lineSettlements, settled, owed, balance, fullyPaid,
      scheduledOn: row.payout_scheduled_on, scheduledBy: row.payout_scheduled_by_name, settlementDue: row.settlement_due_on, dispute: row.dispute_note, splitStatus,
    };
  });
  return { lines, missingTables: Boolean(payments.error || settlements.error) };
}

// Reference of a month line: LOY-202611-xxx (rents) / REP-2611-xxx (split).
export function lineCode(prefix: "LOY" | "REP", line: Pick<MonthLine, "month" | "leaseRef">) {
  const tail = line.leaseRef.replace(/[^A-Za-z0-9]/g, "").slice(-3) || "000";
  const month = prefix === "LOY" ? line.month.replace("-", "") : line.month.slice(2).replace("-", "");
  return `${prefix}-${month}-${tail}`;
}

// Months shown in the month selector: previous, current and next month plus every month with lines.
export function monthChoices(current: string, lines: { month: string }[], shift: (month: string, delta: number) => string) {
  return [...new Set([shift(current, -1), current, shift(current, 1), ...lines.map((line) => line.month)])].sort();
}

// Keeps landlord_statements.status (read by the client portal) in line with the recorded movements:
// mandat → due / collected (rent verified) / settled (owner paid) ; client responsable → due / settled (commission received).
export async function syncStatementStatus(statementId: string) {
  const admin = getSupabaseAdmin();
  const [{ data: statement }, { data: payments }, { data: settlements }] = await Promise.all([
    admin.from("landlord_statements").select("management_mode, rent_tnd, commission_tnd, net_to_landlord_tnd, status, collected_at, settled_at").eq("id", statementId).maybeSingle(),
    admin.from("rent_payments").select("amount_tnd, kind").eq("statement_id", statementId),
    admin.from("landlord_settlements").select("amount_tnd").eq("statement_id", statementId),
  ]);
  const row = statement as { management_mode: LandlordMode; rent_tnd: number; commission_tnd: number; net_to_landlord_tnd: number; status: string; collected_at: string | null; settled_at: string | null } | null;
  if (!row) return;
  const verified = ((payments ?? []) as { amount_tnd: number; kind: string }[]).filter((item) => item.kind === "verified").reduce((sum, item) => sum + Number(item.amount_tnd), 0);
  const all = ((payments ?? []) as { amount_tnd: number }[]).reduce((sum, item) => sum + Number(item.amount_tnd), 0);
  const settled = ((settlements ?? []) as { amount_tnd: number }[]).reduce((sum, item) => sum + Number(item.amount_tnd), 0);
  const now = new Date().toISOString();
  let status: string;
  if (row.management_mode === "delegated") {
    const collected = verified >= Number(row.rent_tnd) - 0.001;
    status = collected && settled >= Number(row.net_to_landlord_tnd) - 0.001 ? "settled" : collected ? "collected" : "due";
  } else {
    status = all >= Number(row.rent_tnd) - 0.001 && settled >= Number(row.commission_tnd) - 0.001 ? "settled" : "due";
  }
  if (status === row.status) return;
  await admin.from("landlord_statements").update({
    status,
    collected_at: status === "due" ? null : row.collected_at ?? (row.management_mode === "delegated" ? now : null),
    settled_at: status === "settled" ? row.settled_at ?? now : null,
  } as never).eq("id", statementId);
}

// ---------------------------------------------------------------------------
// Démarches des étudiants (Mon loyer) : justificatifs, espèces prêtes, délais.
// Tables de 202612080041_student_rent.sql ; `missing` = migration non appliquée (la page reste utilisable).
// ---------------------------------------------------------------------------
export type StudentSubmission = {
  id: string; reference: string; statement_id: string; student_id: string; method: "bank" | "cash"; status: StudentSubmissionStatus;
  payer_name: string | null; amount: number | null; paid_on: string | null; proof_path: string | null; proof_name: string | null;
  submitted_at: string | null; correction_note: string | null; collector_declared_at: string | null; collector_declared_by_name: string | null;
  collector_note: string | null; reviewed_by_name: string | null; reviewed_at: string | null; created_at: string;
};

export type StudentDelay = {
  id: string; statement_id: string; kind: "request" | "report"; status: StudentDelayStatus; original_due_date: string; requested_date: string | null;
  reason: string; decision_note: string | null; decided_by_name: string | null; decided_at: string | null; created_at: string;
};

export type StudentRentActivity = { submissions: Map<string, StudentSubmission[]>; delays: Map<string, StudentDelay>; missing: boolean };

export async function loadStudentRentActivity(): Promise<StudentRentActivity> {
  const admin = getSupabaseAdmin();
  const [submissions, delays] = await Promise.all([
    admin.from("rent_submissions").select("id, reference, statement_id, student_id, method, status, payer_name, amount_tnd, paid_on, proof_path, proof_name, submitted_at, correction_note, collector_declared_at, collector_declared_by_name, collector_note, reviewed_by_name, reviewed_at, created_at")
      .neq("status", "cancelled").order("created_at", { ascending: false }).limit(3000),
    admin.from("rent_delay_requests").select("id, statement_id, kind, status, original_due_date, requested_date, reason, decision_note, decided_by_name, decided_at, created_at")
      .order("created_at", { ascending: false }).limit(3000),
  ]);
  const byStatement = new Map<string, StudentSubmission[]>();
  for (const row of ((submissions.data ?? []) as (Omit<StudentSubmission, "amount"> & { amount_tnd: number | null })[])) {
    const item: StudentSubmission = { ...row, amount: row.amount_tnd === null ? null : Number(row.amount_tnd) };
    byStatement.set(item.statement_id, [...(byStatement.get(item.statement_id) ?? []), item]);
  }
  const delayMap = new Map(((delays.data ?? []) as StudentDelay[]).map((row) => [row.statement_id, row]));
  return { submissions: byStatement, delays: delayMap, missing: Boolean(submissions.error || delays.error) };
}

// Due date after an approved delay.
export function effectiveDue(line: Pick<MonthLine, "id" | "due">, delays: Map<string, StudentDelay>) {
  const delay = delays.get(line.id);
  return delay?.status === "approved" && delay.requested_date ? delay.requested_date : line.due;
}
