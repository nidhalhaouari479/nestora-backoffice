import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/session";
import { getLandlord, getClientCommissionPct, getListingMarkupPct } from "@/lib/catalog";
import { LandlordForm } from "../../LandlordForm";
import { ModePill } from "@/components/landlord/Records";

export const metadata: Metadata = { title: "Modifier le client" };

export default async function EditLandlordPage({ params }: PageProps<"/landlords/[id]/edit">) {
  await requirePermission("landlords.manage", "landlords");
  const landlord = await getLandlord((await params).id);
  if (!landlord) notFound();

  return (
    <div className="page">
      <Link href={`/landlords/${landlord.id}`} className="page-back"><ArrowLeft size={15} aria-hidden="true" />Retour à la fiche</Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Clients · {landlord.reference}</p>
          <h2 className="heading-with-pill">Modifier le client <ModePill mode={landlord.management_mode ?? "delegated"} /></h2>
          <p>{landlord.user_id ? `Portail client actif · identifiant : ${landlord.email}` : "Pas encore d’accès au portail client : renseigne un e-mail et un mot de passe ci-dessous."}</p>
        </div>
      </div>
      <LandlordForm landlord={landlord} markupPct={await getListingMarkupPct()} clientPct={await getClientCommissionPct()} />
    </div>
  );
}
