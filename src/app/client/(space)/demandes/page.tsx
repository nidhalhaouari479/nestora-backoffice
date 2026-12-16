import type { Metadata } from "next";
import Link from "next/link";
import { requireLandlord } from "@/lib/auth/landlord";
import { CLIENT_HOUSE_STATES, LISTING_STATUS, listClientRequests, markRepliesSeen } from "@/lib/client-portal";
import { REQUEST_STATUS, requestStatus, type ClientRequestStatus } from "@/lib/client-requests-shared";

export const metadata: Metadata = { title: "Mes demandes" };

const FILTERS = [
  { value: "all", label: "Toutes" },
  { value: "open", label: "En attente" },
  { value: "done", label: "Traitées" },
  { value: "rejected", label: "Refusées" },
] as const;

const dateTime = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const stateLabel = (value: string | null) => CLIENT_HOUSE_STATES.find((state) => state.value === value)?.label ?? LISTING_STATUS[value ?? ""]?.label ?? value ?? "—";

// The client's requests to the AlmaDwell team and the team's answers (traitée / refusée avec motif).
export default async function ClientRequestsPage({ searchParams }: PageProps<"/client/demandes">) {
  const account = await requireLandlord();
  const params = await searchParams;
  const filter = FILTERS.find((item) => item.value === params.statut)?.value ?? "all";
  const requests = await listClientRequests(account.id);

  // Answers not opened yet: marked « Nouveau » on this visit, then seen (badge of the menu).
  const unseen = new Set(requests.filter((request) => request.status !== "open" && !request.client_seen_at).map((request) => request.id));
  if (unseen.size > 0) await markRepliesSeen(account.id);

  const counts = Object.fromEntries((Object.keys(REQUEST_STATUS) as ClientRequestStatus[]).map((status) => [status, requests.filter((request) => request.status === status).length]));
  const shown = filter === "all" ? requests : requests.filter((request) => request.status === filter);

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h2>Mes demandes</h2>
          <p>Les demandes envoyées à l’équipe AlmaDwell depuis la fiche de vos maisons, et leurs réponses. Pour une nouvelle demande, ouvrez la maison concernée dans <Link href="/client/maisons" className="text-link">Mes maisons</Link>.</p>
        </div>
      </div>

      <nav className="tabs" aria-label="Filtrer mes demandes">
        {FILTERS.map((item) => (
          <Link key={item.value} href={item.value === "all" ? "/client/demandes" : `/client/demandes?statut=${item.value}`} className="tab" aria-current={item.value === filter ? "page" : undefined}>
            {item.label}{item.value !== "all" && counts[item.value] > 0 && <span className="tab-count">{counts[item.value]}</span>}
          </Link>
        ))}
      </nav>

      <section className="panel table-panel">
        {shown.length === 0 ? (
          <p className="panel-empty">{requests.length === 0 ? "Vous n’avez encore envoyé aucune demande." : "Aucune demande dans cette catégorie."}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr><th>Envoyée le</th><th>Maison</th><th>Ma demande</th><th>Statut</th><th>Réponse d’AlmaDwell</th></tr>
              </thead>
              <tbody>
                {shown.map((request) => {
                  const status = requestStatus(request.status);
                  return (
                    <tr key={request.id} aria-current={unseen.has(request.id) ? "true" : undefined}>
                      <td className="nowrap">{dateTime.format(new Date(request.created_at))}</td>
                      <td><Link href={`/client/maisons/${request.listing_id}`} className="request-link"><strong>{request.listing_title}</strong></Link></td>
                      <td className="request-message">
                        {request.kind === "status"
                          ? <><span className="pill pill-info">Changement d’état</span><small>{stateLabel(request.from_status)} → <strong className="inline-strong">{stateLabel(request.to_status)}</strong></small></>
                          : <p>{request.message}</p>}
                      </td>
                      <td className="nowrap">
                        <span className={`pill pill-${status.tone}`}>{status.client}</span>
                        {unseen.has(request.id) && <span className="pill pill-info request-new">Nouveau</span>}
                        {request.handled_at && <small>{dateTime.format(new Date(request.handled_at))}</small>}
                      </td>
                      <td className="request-message">
                        {request.reply
                          ? <p className={`request-reply${request.status === "rejected" ? " is-rejected" : ""}`}><span>{request.status === "rejected" ? "Motif du refus" : "Réponse"}</span>{request.reply}</p>
                          : <span className="muted">{request.status === "open" ? "En cours de traitement par l’équipe." : "—"}</span>}
                      </td>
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
