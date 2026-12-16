import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LISTING_STATUSES } from "@/lib/catalog-shared";
import { requestStatus, type ClientRequestStatus } from "@/lib/client-requests-shared";
import { RequestActions } from "./RequestActions";

export const metadata: Metadata = { title: "Demandes clients" };

type RequestRow = {
  id: string; kind: "change" | "status"; message: string; from_status: string | null; to_status: string | null;
  status: ClientRequestStatus; created_at: string; handled_at: string | null; listing_id: string; landlord_id: string;
  reply?: string | null; // migration 202612140002
  landlords: { full_name: string; phone: string | null; reference: string } | null;
  listings: { title: string; neighborhood: string } | null;
};

const FILTERS = [
  { value: "open", label: "À traiter" },
  { value: "done", label: "Traitées" },
  { value: "rejected", label: "Refusées" },
  { value: "all", label: "Toutes" },
] as const;

const dateTime = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const statusLabel = (value: string | null) => (value === "published" ? "Disponible" : LISTING_STATUSES.find((item) => item.value === value)?.label ?? value ?? "—");

// Messages sent by clients from their house page ("Demander une modification") and the state changes they made.
export default async function ClientRequestsPage({ searchParams }: PageProps<"/client-requests">) {
  const staff = await requireStaff("client-requests");
  const params = await searchParams;
  const filter = FILTERS.find((item) => item.value === params.status)?.value ?? "open";
  const canManage = staff.permissions.includes("properties.manage");

  const supabase = await createSupabaseServerClient();
  let query = supabase.from("listing_change_requests")
    .select("*, landlords(full_name, phone, reference), listings(title, neighborhood)")
    .order("created_at", { ascending: false }).limit(300);
  if (filter !== "all") query = query.eq("status", filter);
  const { data, error } = await query;
  const rows = (data ?? []) as unknown as RequestRow[];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Offre</p>
          <h2>Demandes clients</h2>
          <p>Les demandes de modification envoyées par les clients depuis la fiche de leur maison, et les changements d’état qu’ils ont faits. Chaque réponse ou motif de refus est visible par le client dans son espace.</p>
        </div>
      </div>

      <nav className="tabs" aria-label="Filtrer les demandes">
        {FILTERS.map((item) => (
          <Link key={item.value} href={`/client-requests?status=${item.value}`} className="tab" aria-current={item.value === filter ? "page" : undefined}>{item.label}</Link>
        ))}
      </nav>

      <section className="panel table-panel">
        {error ? (
          <p className="panel-empty">Demandes indisponibles : applique la migration 202612070001_client_listing_requests.sql.</p>
        ) : rows.length === 0 ? (
          <p className="panel-empty">{filter === "open" ? "Aucune demande à traiter." : "Aucune demande."}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr><th>Reçue le</th><th>Client</th><th>Maison</th><th>Demande</th><th>Statut</th><th><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="nowrap">{dateTime.format(new Date(row.created_at))}</td>
                    <td>
                      <Link href={`/landlords/${row.landlord_id}`} className="request-link"><strong>{row.landlords?.full_name ?? "Client"}</strong></Link>
                      <small>{[row.landlords?.phone, row.landlords?.reference].filter(Boolean).join(" · ")}</small>
                    </td>
                    <td>
                      <Link href={`/properties/${row.listing_id}`} className="request-link"><strong>{row.listings?.title ?? "Maison"}</strong></Link>
                      <small>{row.listings?.neighborhood}</small>
                    </td>
                    <td className="request-message">
                      {row.kind === "status"
                        ? <><span className="pill pill-info">Changement d’état</span><small>{statusLabel(row.from_status)} → <strong className="inline-strong">{statusLabel(row.to_status)}</strong></small></>
                        : <><span className="pill pill-warning">Modification</span><p>{row.message}</p></>}
                      {row.reply && <p className={`request-reply${row.status === "rejected" ? " is-rejected" : ""}`}><span>{row.status === "rejected" ? "Motif du refus" : "Réponse envoyée"}</span>{row.reply}</p>}
                    </td>
                    <td><span className={`pill pill-${requestStatus(row.status).tone}`}>{requestStatus(row.status).team}</span>
                      {row.handled_at && <small>{dateTime.format(new Date(row.handled_at))}</small>}</td>
                    <td className="table-actions">
                      {canManage && (
                        <RequestActions id={row.id} listingId={row.listing_id} status={row.status}
                          summary={`${row.landlords?.full_name ?? "Client"} · ${row.listings?.title ?? "Maison"}${row.kind === "change" ? ` — « ${row.message.length > 120 ? `${row.message.slice(0, 120)}…` : row.message} »` : ` — état : ${statusLabel(row.from_status)} → ${statusLabel(row.to_status)}`}`} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
