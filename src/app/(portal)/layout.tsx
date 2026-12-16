import { cookies } from "next/headers";
import { requireStaff } from "@/lib/auth/session";
import { NAV_GROUPS, type Section } from "@/lib/auth/permissions";
import { STUDENTS_SEEN_COOKIE, formatToday, getNavCounts } from "@/lib/ops";
import { PortalShell } from "@/components/portal/PortalShell";
import type { NavGroup } from "@/components/portal/nav";

// Tooltip of each red circle in the sidebar.
const BADGE_LABELS: Record<NonNullable<Section["badge"]>, string> = {
  open_tasks: "tâches ouvertes",
  my_tasks: "tâches qui te sont assignées",
  payments_to_verify: "paiements à vérifier",
  verifications_pending: "documents à vérifier",
  client_requests_open: "demandes clients à traiter",
  landlords_to_verify: "clients à vérifier",
  draft_listings: "maisons en brouillon",
  new_students: "nouveaux étudiants depuis ta dernière visite",
  visits_to_confirm: "visites à confirmer",
  active_holds: "options 24 h en cours",
  draft_leases: "contrats étudiants en brouillon",
  draft_client_contracts: "contrats clients en brouillon",
  open_finance_cases: "remboursements et corrections en cours",
};

export default async function PortalLayout({ children }: LayoutProps<"/">) {
  const staff = await requireStaff();
  const counts = await getNavCounts(staff.permissions, staff.userId, (await cookies()).get(STUDENTS_SEEN_COOKIE)?.value);
  const groups: NavGroup[] = NAV_GROUPS
    .map((group) => ({
      label: group.label,
      items: group.sections
        .filter((section) => staff.permissions.includes(section.permission))
        .map((section) => ({ href: `/${section.slug}`, label: section.label, icon: section.icon, badge: section.badge ? counts[section.badge] : null, badgeLabel: section.badge ? BADGE_LABELS[section.badge] : undefined, clearOnVisit: section.clearOnVisit })),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <PortalShell
      groups={groups}
      user={{ name: staff.fullName, roleLabel: staff.roleLabel }}
      today={formatToday()}
      brandSubtitle="Ops"
      logoutHref="/api/auth/logout"
      fallbackTitle="AlmaDwell Ops"
      notifications={{ count: counts.urgent, href: "/workspace", label: "Actions urgentes" }}
      searchPermissions={staff.permissions}
    >
      {children}
    </PortalShell>
  );
}
