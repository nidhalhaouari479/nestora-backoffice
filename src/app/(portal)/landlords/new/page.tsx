import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/session";
import { getClientCommissionPct, getListingMarkupPct } from "@/lib/catalog";
import { LandlordForm } from "../LandlordForm";

export const metadata: Metadata = { title: "Nouveau client" };

export default async function NewLandlordPage() {
  await requirePermission("landlords.manage", "landlords");
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Clients</p>
          <h2>Nouveau client</h2>
          <p>Choisis d’abord le type de client avec l’interrupteur : client responsable ou mandat complet AlmaDwell. Le propriétaire pourra ensuite être associé à une ou plusieurs maisons.</p>
        </div>
      </div>
      <LandlordForm markupPct={await getListingMarkupPct()} clientPct={await getClientCommissionPct()} />
    </div>
  );
}
