import { requireLandlord } from "@/lib/auth/landlord";
import { countPendingVisits, countUnseenReplies } from "@/lib/client-portal";
import { formatToday } from "@/lib/ops";
import { PortalShell } from "@/components/portal/PortalShell";
import type { NavGroup } from "@/components/portal/nav";

// Client portal shell: same design as the team portal, with the client's own menu.
export default async function ClientSpaceLayout({ children }: LayoutProps<"/client">) {
  const account = await requireLandlord();
  const [pending, replies] = await Promise.all([countPendingVisits(account.id), countUnseenReplies(account.id)]);
  const groups: NavGroup[] = [
    {
      label: "Mon espace",
      items: [
        { href: "/client", label: "Tableau de bord", icon: "grid", exact: true },
        { href: "/client/visites", label: "Demandes de visite", icon: "calendar-days", badge: pending },
        { href: "/client/calendrier", label: "Calendrier", icon: "calendar" },
      ],
    },
    {
      label: "Mes biens",
      items: [
        { href: "/client/maisons", label: "Mes maisons", icon: "home" },
        { href: "/client/locataires", label: "Mes locataires", icon: "users" },
        { href: "/client/demandes", label: "Mes demandes", icon: "megaphone", badge: replies, badgeLabel: "Nouvelles réponses d’AlmaDwell", clearOnVisit: true },
      ],
    },
    {
      label: "Gestion",
      items: [
        { href: "/client/finances", label: "Finances", icon: "card" },
        { href: "/client/contrat", label: "Contrat AlmaDwell", icon: "scroll" },
        { href: "/client/contrats-etudiants", label: "Contrats étudiants", icon: "file" },
      ],
    },
  ];

  return (
    <PortalShell
      groups={groups}
      user={{ name: account.fullName, roleLabel: `${account.mode === "direct" ? "Client responsable" : "Mandat AlmaDwell"} · ${account.companyName ?? account.reference}` }}
      today={formatToday()}
      brandSubtitle="Espace client"
      logoutHref="/api/auth/logout?to=client"
      fallbackTitle="Espace client"
      notifications={{ count: pending, href: "/client/visites", label: "Demandes de visite à traiter" }}
    >
      {children}
    </PortalShell>
  );
}
