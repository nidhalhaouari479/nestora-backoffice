import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { requirePermission } from "@/lib/auth/session";
import { getListing, getClientCommissionPct, getListingMarkupPct, listActiveLandlords, listFaculties, listFeatures, listingStatus } from "@/lib/catalog";
import { ListingForm } from "../ListingForm";

export const metadata: Metadata = { title: "Modifier la maison" };

export default async function EditListingPage({ params }: PageProps<"/properties/[id]">) {
  await requirePermission("properties.manage", "properties");
  const [listing, landlords, faculties, features, markupPct] = await Promise.all([getListing((await params).id), listActiveLandlords(), listFaculties(), listFeatures(), getListingMarkupPct()]);
  if (!listing) notFound();
  const status = listingStatus(listing.status);

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Maisons · <span className={`pill pill-${status.tone}`}>{status.label}</span></p>
          <h2>{listing.title}</h2>
        </div>
        <div className="page-actions">
          <Link href={`/properties/${listing.id}/verification`} className="button-outline"><ShieldCheck size={16} aria-hidden="true" />Vérification &amp; publication</Link>
        </div>
      </div>
      <ListingForm listing={listing} landlords={landlords} faculties={faculties} features={features} markupPct={markupPct} clientPct={await getClientCommissionPct()} />
    </div>
  );
}
