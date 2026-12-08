import type { Metadata } from "next";
import { requireLandlord } from "@/lib/auth/landlord";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { loadLandlordRecords, studentContacts } from "@/lib/landlord-records";
import { LANDLORD_MODES, money } from "@/lib/landlord-shared";
import { LeasesTable, TablePanel } from "@/components/landlord/Records";

export const metadata: Metadata = { title: "Contrats étudiants" };

// Leases of the client's houses. Student details follow the client's type (see studentContacts).
export default async function ClientLeasesPage() {
  const account = await requireLandlord();
  const records = await loadLandlordRecords(getSupabaseAdmin(), account.id);
  const leases = records.leases.filter((lease) => lease.status !== "draft");
  const contacts = await studentContacts(leases.map((lease) => lease.student_id ?? ""), account.mode);
  const active = leases.filter((lease) => lease.status === "active");
  const monthly = active.reduce((sum, lease) => sum + lease.monthly_rent_tnd, 0);

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h2>Contrats avec les étudiants</h2>
          <p>{LANDLORD_MODES[account.mode].signer}. {active.length} contrat{active.length > 1 ? "s" : ""} en vigueur · {money(monthly)} de loyers par mois.</p>
        </div>
      </div>
      <TablePanel title="Contrats" hint={account.mode === "direct" ? "Avec toutes les coordonnées de tes locataires." : "AlmaDwell gère les étudiants : nom et numéro uniquement."}
        count={leases.length} empty="Aucun contrat étudiant pour le moment.">
        <LeasesTable leases={leases} contacts={contacts} />
      </TablePanel>
    </div>
  );
}
