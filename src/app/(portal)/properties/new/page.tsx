import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/session";
import { getClientCommissionPct, getListingMarkupPct, listActiveLandlords, listFaculties, listFeatures } from "@/lib/catalog";
import { ListingForm } from "../ListingForm";

export const metadata: Metadata = { title: "Nouvelle maison" };

export default async function NewListingPage() {
  await requirePermission("properties.manage", "properties");
  const [landlords, faculties, features, markupPct] = await Promise.all([listActiveLandlords(), listFaculties(), listFeatures(), getListingMarkupPct()]);

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Maisons</p>
          <h2>Nouvelle maison</h2>
          <p>Choisis le client propriétaire et au moins une faculté proche.</p>
        </div>
      </div>
      <ListingForm landlords={landlords} faculties={faculties} features={features} markupPct={markupPct} clientPct={await getClientCommissionPct()} />
    </div>
  );
}
