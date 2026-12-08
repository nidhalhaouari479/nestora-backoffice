import type { Metadata } from "next";
import { requireLandlord } from "@/lib/auth/landlord";
import { TENANT_STATUS, listClientTenants } from "@/lib/client-portal";
import { loadLandlordRecords, studentContacts } from "@/lib/landlord-records";
import { CONTRACT_STATUS, LANDLORD_MODES } from "@/lib/landlord-shared";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { formatDate } from "@/lib/students";

export const metadata: Metadata = { title: "Mes locataires" };

type Row = { key: string; studentId: string | null; name: string; phone: string; house: string; status: { label: string; tone: string }; since: string; reference: string };

// Students renting (or about to rent) the client's houses. What is shown depends on the client's type:
// client responsable → every contact detail; mandat complet → name and phone only (filtered on the server).
export default async function ClientTenantsPage() {
  const account = await requireLandlord();
  const [tenants, records] = await Promise.all([listClientTenants(account.id), loadLandlordRecords(getSupabaseAdmin(), account.id)]);
  const direct = account.mode === "direct";

  const linkedCases = new Set(records.leases.map((lease) => lease.rental_case_id).filter(Boolean));
  const rows: Row[] = [
    ...tenants.filter((tenant) => !linkedCases.has(tenant.id)).map((tenant) => ({
      key: tenant.id, studentId: tenant.student_id, name: tenant.student_name, phone: "", house: tenant.listing_title,
      status: TENANT_STATUS[tenant.status] ?? { label: tenant.status, tone: "neutral" }, since: tenant.created_at, reference: tenant.reference,
    })),
    ...records.leases.filter((lease) => lease.status !== "cancelled").map((lease) => ({
      key: lease.id, studentId: lease.student_id, name: lease.student_name, phone: lease.student_phone, house: lease.listing_title,
      status: CONTRACT_STATUS[lease.status] ?? { label: lease.status, tone: "neutral" }, since: lease.start_date, reference: lease.reference,
    })),
  ];
  const contacts = await studentContacts(rows.map((row) => row.studentId ?? ""), account.mode);

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h2>Mes locataires</h2>
          <p>Les étudiants qui louent tes maisons, et les dossiers de location en cours.</p>
        </div>
      </div>
      <p className="notice notice-info flash">
        {LANDLORD_MODES[account.mode].label} : {direct ? "tu vois toutes les coordonnées de tes locataires et tu es leur contact direct." : "AlmaDwell est l’interlocuteur des étudiants ; tu vois leur nom et leur numéro."}
      </p>

      <section className="panel table-panel">
        {rows.length === 0 ? (
          <p className="panel-empty">Aucun étudiant ne loue encore tes maisons.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Étudiant</th><th>Téléphone</th>
                  {direct && <><th>E-mail</th><th>Faculté</th><th>Genre</th><th>Contact préféré</th></>}
                  <th>Maison</th><th>Statut</th><th>Depuis le</th><th>Référence</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const contact = row.studentId ? contacts.get(row.studentId) : undefined;
                  const details = contact?.details;
                  return (
                    <tr key={row.key}>
                      <td><strong>{contact?.name || row.name}</strong></td>
                      <td className="nowrap">{contact?.phone || row.phone || "—"}</td>
                      {direct && <><td>{details?.email ?? "—"}</td><td>{details?.university ?? "—"}</td><td>{details?.gender ?? "—"}</td><td>{details?.channel ?? "—"}</td></>}
                      <td>{row.house}</td>
                      <td><span className={`pill pill-${row.status.tone}`}>{row.status.label}</span></td>
                      <td className="nowrap">{formatDate(row.since)}</td>
                      <td className="mono">{row.reference}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
