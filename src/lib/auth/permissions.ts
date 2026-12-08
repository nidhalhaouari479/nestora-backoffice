export type StaffRole = "super_admin" | "operations_manager" | "operations_agent" | "finance" | "field_agent" | "content_editor";

export const ROLE_LABELS: Record<StaffRole, string> = {
  super_admin: "Super administrateur",
  operations_manager: "Responsable Opérations",
  operations_agent: "Agent Opérations",
  finance: "Finance",
  field_agent: "Agent terrain",
  content_editor: "Éditeur de contenu",
};

export type NavIcon =
  | "grid" | "user-check" | "list" | "check" | "calendar-range" | "alert" | "home" | "shield" | "calendar"
  | "users" | "calendar-days" | "clock" | "key" | "file" | "card" | "key-round" | "chart" | "layout"
  | "building" | "sliders" | "settings" | "bell" | "megaphone" | "users-cog" | "scroll" | "contact" | "wallet";

export type Section = {
  slug: string;
  label: string;
  permission: string;
  icon: NavIcon;
  // Red circle in the sidebar: a key of NavCounts (lib/ops.ts).
  badge?: "open_tasks" | "my_tasks" | "payments_to_verify" | "verifications_pending" | "client_requests_open" | "landlords_to_verify"
    | "draft_listings" | "new_students" | "visits_to_confirm" | "active_holds" | "cases_need_action" | "draft_client_contracts" | "open_finance_cases";
  // The badge counts "new since last visit": it disappears as soon as the section is opened.
  clearOnVisit?: boolean;
  // Shown on the Access Denied screen (AP1A_18).
  deniedAction: string;
};

// Only modules with real screens are listed; unknown slugs return 404.
export const NAV_GROUPS: { label: string; sections: Section[] }[] = [
  {
    label: "Contrôle",
    sections: [
      { slug: "command-center", label: "Command Center", permission: "command_center.view", icon: "grid", badge: "open_tasks", deniedAction: "d’ouvrir le Command Center" },
      { slug: "workspace", label: "Mon espace", permission: "workspace.view", icon: "user-check", badge: "my_tasks", deniedAction: "d’ouvrir l’espace personnel" },
      { slug: "planning", label: "Planning", permission: "planning.view", icon: "calendar-range", deniedAction: "de consulter le planning" },
    ],
  },
  {
    label: "Offre",
    sections: [
      { slug: "landlords", label: "Clients", permission: "landlords.view", icon: "contact", badge: "landlords_to_verify", deniedAction: "de consulter les clients propriétaires" },
      { slug: "properties", label: "Maisons", permission: "properties.view", icon: "home", badge: "draft_listings", deniedAction: "de gérer les maisons" },
      { slug: "client-requests", label: "Demandes clients", permission: "properties.view", icon: "megaphone", badge: "client_requests_open", deniedAction: "de consulter les demandes des clients sur leurs maisons" },
      { slug: "features", label: "Caractéristiques", permission: "properties.view", icon: "sliders", deniedAction: "de gérer les caractéristiques des maisons" },
      { slug: "universities", label: "Facultés", permission: "universities.view", icon: "building", deniedAction: "de gérer les facultés" },
    ],
  },
  {
    label: "Étudiants",
    sections: [
      { slug: "students", label: "Étudiants", permission: "students.view", icon: "users", badge: "new_students", clearOnVisit: true, deniedAction: "de consulter les dossiers étudiants" },
      { slug: "visits", label: "Visites", permission: "visits.view", icon: "calendar-days", badge: "visits_to_confirm", deniedAction: "de gérer les visites" },
      { slug: "holds", label: "Hold 24h", permission: "holds.view", icon: "clock", badge: "active_holds", deniedAction: "de consulter les options 24 h des étudiants" },
      { slug: "verifications", label: "Demandes de vérification", permission: "verifications.manage", icon: "shield", badge: "verifications_pending", deniedAction: "de traiter les demandes de vérification des étudiants" },
      { slug: "wallets", label: "Wallet", permission: "wallets.view", icon: "wallet", deniedAction: "de consulter les portefeuilles et les parrainages" },
    ],
  },
  {
    label: "Contrats & finances",
    sections: [
      { slug: "student-contracts", label: "Contrats étudiants", permission: "landlords.view", icon: "file", badge: "cases_need_action", deniedAction: "de consulter les contrats avec les étudiants" },
      { slug: "client-contracts", label: "Contrats clients", permission: "landlords.view", icon: "file", badge: "draft_client_contracts", deniedAction: "de consulter les contrats avec les clients" },
      { slug: "booking-payments", label: "Paiements de réservation", permission: "payments.view", icon: "file", badge: "payments_to_verify", deniedAction: "de consulter les paiements de réservation" },
      { slug: "rents", label: "Loyers mensuels", permission: "landlord_finance.manage", icon: "file", deniedAction: "de consulter les loyers mensuels" },
      { slug: "settlements", label: "Commissions & reversements", permission: "landlord_finance.manage", icon: "file", deniedAction: "de consulter les commissions et reversements" },
      { slug: "refunds", label: "Remboursements & corrections", permission: "payments.view", icon: "file", badge: "open_finance_cases", deniedAction: "de consulter les remboursements et corrections" },
    ],
  },
  {
    label: "Paramètres",
    sections: [
      { slug: "settings", label: "Réglages", permission: "settings.manage", icon: "settings", deniedAction: "de modifier les réglages (RIB, banque, frais de visite)" },
    ],
  },
];

export const SECTIONS = NAV_GROUPS.flatMap((group) => group.sections);

export function findSection(slug: string) {
  return SECTIONS.find((section) => section.slug === slug);
}

// First screen the role is allowed to open after login.
export function homeFor(permissions: string[]) {
  return SECTIONS.find((section) => permissions.includes(section.permission))?.slug ?? "workspace";
}
