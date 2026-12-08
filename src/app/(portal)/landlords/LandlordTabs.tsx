import Link from "next/link";

const TABS = [
  { key: "profile", label: "Fiche client", path: "" },
  { key: "contracts", label: "Contrats", path: "/contracts" },
  { key: "finances", label: "Finances", path: "/finances" },
  { key: "calendar", label: "Calendrier", path: "/calendar" },
] as const;

// Sub-navigation of one client: record, contracts (AlmaDwell + students), finances, calendar.
export function LandlordTabs({ id, current }: { id: string; current: (typeof TABS)[number]["key"] }) {
  return (
    <nav className="tabs" aria-label="Sections du client">
      {TABS.map((tab) => (
        <Link key={tab.key} href={`/landlords/${id}${tab.path}`} className="tab" aria-current={tab.key === current ? "page" : undefined}>{tab.label}</Link>
      ))}
    </nav>
  );
}
