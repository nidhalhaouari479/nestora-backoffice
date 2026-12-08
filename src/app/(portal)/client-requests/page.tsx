import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LISTING_STATUSES } from "@/lib/catalog-shared";
import { RequestDoneButton } from "./RequestDoneButton";

export const metadata: Metadata = { title: "Demandes clients" };

type RequestRow = {
  id: string; kind: "change" | "status"; message: string; from_status: string | null; to_status: string | null;
  status: "open" | "done"; created_at: string; handled_at: string | null; listing_id: string; landlord_id: string;
  landlords: { full_name: string; phone: string | null; reference: string } | null;
  listings: { title: string; neighborhood: string } | null;
};

const FILTERS = [
  { value: "open", label: "À traiter" },
  { value: "done", label: "Traitées" },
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
          <p>Les demandes de modification envoyées par les clients depuis la fiche de leur maison, et les changements d’état qu’ils ont faits.</p>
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
                    </td>
                    <td><span className={`pill ${row.status === "done" ? "pill-success" : "pill-warning"}`}>{row.status === "done" ? "Traitée" : "À traiter"}</span>
                      {row.handled_at && <small>{dateTime.format(new Date(row.handled_at))}</small>}</td>
                    <td className="table-actions">
                      {canManage && <Link href={`/properties/${row.listing_id}`} className="table-link">Modifier la maison</Link>}{" "}
                      {canManage && <RequestDoneButton id={row.id} done={row.status === "done"} />}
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
