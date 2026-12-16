import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { requestInfo } from "./request-info";

export type AuditAction =
  | "login_failed" | "login_password_ok" | "login_blocked_not_staff" | "two_factor_sent" | "two_factor_failed"
  | "two_factor_locked" | "login_success" | "session_expired" | "logout" | "access_denied"
  | "landlord_created" | "landlord_updated" | "faculty_created" | "faculty_updated" | "faculties_reordered" | "client_house_status_changed" | "client_change_requested" | "client_request_handled" | "listing_created" | "listing_updated"
  | "feature_created" | "feature_updated" | "feature_deleted" | "visit_confirmed" | "visit_cancelled" | "visit_completed" | "visit_alternatives_proposed" | "reservation_validated" | "settings_updated"
  | "calendar_updated" | "client_login_failed" | "client_login_success" | "client_calendar_updated"
  | "landlord_contract_saved" | "lease_contract_saved" | "landlord_statements_generated" | "landlord_statement_updated"
  | "verification_approved" | "verification_rejected" | "verification_correction_requested" | "name_change_approved" | "name_change_rejected" | "student_submissions_approved" | "landlord_status_changed" | "landlord_verification_changed"
  | "listing_verification_changed" | "listing_published" | "listing_unpublished" | "listing_extra_info_changed";

// Audit failures must never block the user flow, so errors are only logged.
export async function audit(action: AuditAction, actorId: string | null, resource: string | null = null, metadata: Record<string, unknown> = {}) {
  try {
    const { ip, userAgent } = await requestInfo();
    const { error } = await getSupabaseAdmin().from("audit_log").insert({
      actor_id: actorId,
      action,
      resource,
      metadata,
      ip_address: ip,
      user_agent: userAgent,
    } as never);
    if (error) console.error(`[audit] ${action}: ${error.message}`);
  } catch (error) {
    console.error(`[audit] ${action}:`, error);
  }
}
