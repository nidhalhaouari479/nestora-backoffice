import { createSupabaseServerClient } from "@/lib/supabase/server";

export const TIME_ZONE = "Africa/Tunis";

export type Tone = "warning" | "info" | "success" | "danger" | "neutral";

export type OpsTask = {
  id: string;
  kind: string;
  title: string;
  detail: string;
  status_label: string;
  tone: Tone;
  action_label: string;
  initials: string;
  due_at: string | null;
};

export type ScheduleEvent = { id: string; starts_at: string; title: string; detail: string; tone: Tone };

export type CommandCenterStats = {
  published_listings: number;
  published_this_week: number;
  available_places: number;
  availability_fresh_pct: number;
  active_cases: number;
  cases_need_action: number;
  cases_complete_pct: number;
  visits_today: number;
  visits_to_confirm: number;
  holds_under_3h: number;
  holds_at_risk: number;
  payments_to_verify: number;
  oldest_payment_minutes: number;
  payments_reconciled_pct: number;
  sla_pct: number;
  open_tasks: number;
};

export type WorkspaceStats = {
  open_tasks: number;
  due_before_13: number;
  approvals: number;
  sensitive_payments: number;
  planning_today: number;
  next_event_at: string | null;
  at_risk: number;
  oldest_at_risk_minutes: number;
  in_time_pct: number;
  median_minutes: number;
  reopened: number;
};

const TASK_COLUMNS = "id, kind, title, detail, status_label, tone, action_label, initials, due_at";

// Minutes between Tunis wall-clock time and UTC at a given instant.
function tunisOffsetMinutes(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)!.value);
  const wallClockAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((wallClockAsUtc - date.getTime()) / 60_000);
}

// Start and end of "today" in Tunis, as ISO strings.
function todayRange() {
  const now = new Date();
  const offset = tunisOffsetMinutes(now);
  const local = new Date(now.getTime() + offset * 60_000);
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset * 60_000;
  return { from: new Date(start).toISOString(), to: new Date(start + 86_400_000).toISOString() };
}

export function formatTime(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export function formatToday() {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
}

// Data is read with the staff member's own session, so RLS (is_verified_staff) applies.
export async function getCommandCenter() {
  const supabase = await createSupabaseServerClient();
  const { from, to } = todayRange();
  const [stats, tasks, events] = await Promise.all([
    supabase.rpc("ops_command_center_stats"),
    supabase.from("ops_tasks").select(TASK_COLUMNS).is("completed_at", null).order("priority", { ascending: false }).limit(5),
    supabase.from("ops_schedule_events").select("id, starts_at, title, detail, tone").gte("starts_at", from).lt("starts_at", to).order("starts_at").limit(6),
  ]);
  if (stats.error) throw new Error(`ops_command_center_stats: ${stats.error.message}`);
  return {
    stats: stats.data as CommandCenterStats,
    tasks: (tasks.data ?? []) as OpsTask[],
    events: (events.data ?? []) as ScheduleEvent[],
  };
}

export async function getWorkspace(userId: string) {
  const supabase = await createSupabaseServerClient();
  const { from, to } = todayRange();
  const [stats, tasks, events] = await Promise.all([
    supabase.rpc("ops_workspace_stats"),
    supabase.from("ops_tasks").select(TASK_COLUMNS).eq("assignee_id", userId).is("completed_at", null).order("priority", { ascending: false }).limit(6),
    supabase.from("ops_schedule_events").select("id, starts_at, title, detail, tone").eq("assignee_id", userId).gte("starts_at", from).lt("starts_at", to).order("starts_at").limit(6),
  ]);
  if (stats.error) throw new Error(`ops_workspace_stats: ${stats.error.message}`);
  return {
    stats: stats.data as WorkspaceStats,
    tasks: (tasks.data ?? []) as OpsTask[],
    events: (events.data ?? []) as ScheduleEvent[],
  };
}


// ---------------------------------------------------------------------------
// Sidebar badges (red circles): what is waiting for the team in each section.
// Each count runs with the staff member's own rights (RLS); null = no badge (no right, or table missing).
// ---------------------------------------------------------------------------

export type NavCounts = {
  open_tasks: number | null; my_tasks: number | null; payments_to_verify: number | null; verifications_pending: number | null;
  client_requests_open: number | null; landlords_to_verify: number | null; draft_listings: number | null; new_students: number | null;
  visits_to_confirm: number | null; active_holds: number | null; draft_leases: number | null; draft_client_contracts: number | null;
  open_finance_cases: number | null; urgent: number;
};

// Last visit of the Étudiants page (cookie set by proxy.ts). Without it: students of the last 7 days.
export const STUDENTS_SEEN_COOKIE = "nestora_seen_students";

type CountQuery = ReturnType<Awaited<ReturnType<typeof createSupabaseServerClient>>["from"]>;

export async function getNavCounts(permissions: string[], userId: string, studentsSeenAt?: string | null): Promise<NavCounts> {
  const supabase = await createSupabaseServerClient();
  const can = (permission: string) => permissions.includes(permission);
  const count = async (allowed: boolean, table: string, filter: (query: ReturnType<CountQuery["select"]>) => PromiseLike<{ count: number | null; error: unknown }>) => {
    if (!allowed) return null;
    const { count: value, error } = await filter(supabase.from(table).select("id", { count: "exact", head: true }));
    return error ? null : value ?? 0;
  };
  const since = studentsSeenAt && !Number.isNaN(Date.parse(studentsSeenAt)) ? studentsSeenAt : new Date(Date.now() - 7 * 86_400_000).toISOString();

  const commandCenter = can("command_center.view");
  // Every count in a single parallel batch (one round trip instead of two).
  const [
    verifications_pending, client_requests_open, landlords_to_verify, draft_listings, visits_to_confirm, active_holds,
    draft_leases, draft_client_contracts, open_finance_cases, my_tasks, new_students, stats, urgent,
  ] = await Promise.all([
    count(can("verifications.manage"), "student_verifications", (q) => q.eq("status", "pending")),
    count(can("properties.view"), "listing_change_requests", (q) => q.eq("status", "open")),
    count(can("landlords.view"), "landlords", (q) => q.eq("is_active", true).eq("verification_status", "pending")),
    count(can("properties.view"), "listings", (q) => q.eq("status", "draft")),
    count(can("visits.view"), "visit_requests", (q) => q.in("status", ["requested", "slot_confirmation"])),
    count(can("holds.view"), "holds", (q) => q.eq("status", "active").gt("expires_at", new Date().toISOString())),
    // Same figure as the « Brouillons » card of Contrats étudiants (leases to finalise and sign).
    count(can("landlords.view"), "lease_contracts", (q) => q.eq("status", "draft")),
    count(can("landlords.view"), "landlord_contracts", (q) => q.eq("status", "draft")),
    count(can("payments.view"), "finance_cases", (q) => q.in("status", ["review", "pending", "approved"])),
    count(can("workspace.view"), "ops_tasks", (q) => q.eq("assignee_id", userId).is("completed_at", null)),
    // student_profiles has no "id" column: count on user_id.
    can("students.view")
      ? supabase.from("student_profiles").select("user_id", { count: "exact", head: true }).gt("created_at", since)
        .then(({ count: value, error }) => (error ? null : value ?? 0))
      : Promise.resolve(null),
    commandCenter ? supabase.rpc("ops_command_center_stats").then(({ data }) => data as CommandCenterStats | null) : Promise.resolve(null),
    count(commandCenter, "ops_tasks", (q) => q.is("completed_at", null).lt("due_at", new Date(Date.now() + 3_600_000).toISOString())),
  ]);

  return {
    my_tasks, verifications_pending, client_requests_open, landlords_to_verify, draft_listings, new_students,
    visits_to_confirm, active_holds, draft_leases, draft_client_contracts, open_finance_cases,
    open_tasks: commandCenter ? stats?.open_tasks ?? null : null,
    payments_to_verify: commandCenter && can("payments.view") ? stats?.payments_to_verify ?? null : null,
    urgent: urgent ?? 0,
  };
}
