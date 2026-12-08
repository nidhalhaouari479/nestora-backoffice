import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { VISIT_STATUSES, formatDate } from "@/lib/students";
import { VISIT_FILTERS, formatSlot, formatVisitDay, isPendingVisit, listVisits } from "@/lib/visits";
import { Flash } from "@/components/admin/Flash";
import { VisitChooser } from "@/components/visits/VisitChooser";
import { CancelVisitButton } from "@/components/visits/CancelVisitButton";
import { ProposeAlternativesButton } from "@/components/visits/ProposeAlternativesButton";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { slotFreeness, visitWindow } from "@/lib/client-portal";
import { cancelVisitAction, chooseVisitSlotAction, completeVisitOutcomeAction, proposeVisitAlternativesAction } from "./actions";
import { VisitOutcomeButton } from "@/components/visits/VisitOutcomeButton";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Visites" };

export default async function VisitsPage({ searchParams }: PageProps<"/visits">) {
  await requireStaff("visits");
  const params = await searchParams;
  const requested = typeof params.filter === "string" ? params.filter : "pending";
  const filter = VISIT_FILTERS.find((item) => item.value === requested)?.value ?? "pending";
  const error = typeof params.error === "string" ? params.error : "";
  const visits = await listVisits(filter);
  // Result entered with "Visite effectuée" (migration 202612070003); empty before it is applied.
  const supabase = await createSupabaseServerClient();
  const completedIds = visits.filter((visit) => visit.status === "completed").map((visit) => visit.id);
  const { data: outcomeRows } = completedIds.length
    ? await supabase.from("visit_requests").select("id, outcome, outcome_note, outcome_amount_tnd, rental_cases:outcome_case_id(reference)").in("id", completedIds)
    : { data: [] };
  const outcomes = new Map(((outcomeRows ?? []) as unknown as VisitOutcome[]).map((row) => [row.id, row]));
  const range = visitWindow();
  // Two slots proposed to the student / cancellation reason (migration 202612080021; empty before it is applied).
  const extraIds = visits.filter((visit) => visit.status === "slot_confirmation" || visit.status === "cancelled").map((visit) => visit.id);
  const { data: extraRows } = extraIds.length
    ? await supabase.from("visit_requests").select("id, alternative_slots, cancel_reason").in("id", extraIds)
    : { data: [] };
  const extras = new Map(((extraRows ?? []) as VisitExtra[]).map((row) => [row.id, row]));

  // Is each proposal still free in the AlmaDwell calendar AND the client's calendar?
  const pendingVisits = visits.filter((visit) => isPendingVisit(visit.status));
  const { data: owners } = pendingVisits.length
    ? await getSupabaseAdmin().from("listings").select("id, landlord_id").in("id", [...new Set(pendingVisits.map((visit) => visit.listing_id))])
    : { data: [] };
  const landlordOf = new Map(((owners ?? []) as { id: string; landlord_id: string | null }[]).map((row) => [row.id, row.landlord_id]));
  const freeness = new Map<string, Map<string, boolean>>();
  await Promise.all(pendingVisits.map(async (visit) => {
    freeness.set(visit.id, await slotFreeness(landlordOf.get(visit.listing_id) ?? null, visit.proposed_slots.map((slot) => ({ date: slot.date, hour: Number(slot.start.slice(0, 2)) }))));
  }));

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Étudiants</p>
          <h2>Visites</h2>
          <p>L’étudiant propose jusqu’à 3 créneaux. Accepte l’un d’eux ou choisis un autre créneau libre : la visite passe en vert dans les calendriers d’AlmaDwell et du client. Tu peux aussi proposer deux créneaux à l’étudiant, qui choisit dans l’application, ou annuler avec un motif qu’il verra.</p>
        </div>
      </div>

      <nav className="tabs" aria-label="Filtrer les visites">
        {VISIT_FILTERS.map((item) => (
          <Link key={item.value} href={`/visits?filter=${item.value}`} className="tab" aria-current={item.value === filter ? "page" : undefined}>{item.label}</Link>
        ))}
      </nav>

      <Flash saved={params.saved} />
      {error && <p className="notice notice-error flash" role="alert"><AlertCircle size={16} aria-hidden="true" />{error}</p>}

      <section className="panel table-panel">
        {visits.length === 0 ? (
          <p className="panel-empty">{filter === "pending" ? "Aucune demande de visite à traiter." : "Aucune visite dans cette liste."}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table visits-table">
              <thead>
                <tr><th>Étudiant</th><th>Maison</th><th>Date finale</th><th>Statut</th><th><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {visits.map((visit) => {
                  const pending = isPendingVisit(visit.status);
                  const status = VISIT_STATUSES[visit.status];
                  return (
                    <tr key={visit.id}>
                      <td>
                        {visit.student_profile_id
                          ? <Link href={`/students/${visit.student_profile_id}`} className="name-link">{visit.student_name ?? visit.student_email ?? "Étudiant"}</Link>
                          : <strong>{visit.student_name ?? "Étudiant"}</strong>}
                        <small>{visit.student_phone ?? visit.student_email ?? "—"}</small>
                        <small className="mono">{visit.reference}</small>
                      </td>
                      <td><Link href={`/properties/${visit.listing_id}`} className="name-link">{visit.listing_title}</Link><small>{visit.listing_neighborhood}</small></td>
                      <td>
                        {pending ? (
                          <VisitChooser
                            visitId={visit.id}
                            compact
                            minDate={range.today}
                            maxDate={range.max}
                            action={chooseVisitSlotAction}
                            proposals={visit.proposed_slots.map((slot) => ({ ...slot, free: freeness.get(visit.id)?.get(`${slot.date}|${Number(slot.start.slice(0, 2))}`) ?? false }))}
                          />
                        ) : visit.confirmed_date ? (
                          <><strong>{formatVisitDay(visit.confirmed_date)}</strong><small>{formatSlot(visit.slot_start, visit.slot_end)}</small></>
                        ) : (
                          <small>{visit.proposed_slots.map((proposal) => formatVisitDay(proposal.date)).join(" · ") || "—"}</small>
                        )}
                      </td>
                      <td>
                        <span className={`pill pill-${status?.tone ?? "neutral"}`}>{status?.label ?? visit.status}</span>
                        <small className="nowrap">Demandée le {formatDate(visit.created_at, true)}</small>
                        {visit.status === "completed" && <OutcomeLine outcome={outcomes.get(visit.id)} />}
                        {visit.status === "slot_confirmation" && extras.get(visit.id)?.alternative_slots?.length ? (
                          <small className="visit-alt-note">
                            Proposé à l’étudiant : {extras.get(visit.id)!.alternative_slots!.map((slot) => `${formatVisitDay(slot.date)} ${slot.start}`).join(" · ")}
                          </small>
                        ) : null}
                        {visit.status === "cancelled" && extras.get(visit.id)?.cancel_reason && <small className="outcome-note-text">Motif : « {extras.get(visit.id)!.cancel_reason} »</small>}
                      </td>
                      <td className="table-actions">
                        <div className="action-stack">
                          {(visit.status === "confirmed" || (visit.status === "completed" && (outcomes.get(visit.id)?.outcome ?? "thinking") === "thinking")) && (
                            <VisitOutcomeButton visitId={visit.id} reference={visit.reference} studentName={visit.student_name ?? "Étudiant"} listingTitle={visit.listing_title}
                              update={visit.status === "completed"} action={completeVisitOutcomeAction} />
                          )}
                          {pending && (
                            <ProposeAlternativesButton visitId={visit.id} reference={visit.reference} studentName={visit.student_name ?? "Étudiant"}
                              minDate={range.today} maxDate={range.max} action={proposeVisitAlternativesAction} />
                          )}
                          {(pending || visit.status === "confirmed") && (
                            <CancelVisitButton visitId={visit.id} reference={visit.reference} confirmed={visit.status === "confirmed"} action={cancelVisitAction} />
                          )}
                        </div>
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

type VisitExtra = { id: string; alternative_slots: { date: string; start: string; end: string }[] | null; cancel_reason: string | null };

type VisitOutcome = { id: string; outcome: "declined" | "thinking" | "booked" | null; outcome_note: string | null; outcome_amount_tnd: number | null; rental_cases: { reference: string } | null };

const OUTCOME_LABELS = {
  declined: { label: "Ne loue pas", tone: "neutral" },
  thinking: { label: "Réfléchit", tone: "warning" },
  booked: { label: "Location confirmée", tone: "success" },
} as const;

// Result of a completed visit, under its status.
function OutcomeLine({ outcome }: { outcome?: VisitOutcome }) {
  if (!outcome?.outcome) return <small className="outcome-line muted">Résultat non renseigné</small>;
  const info = OUTCOME_LABELS[outcome.outcome];
  return (
    <span className="outcome-line">
      <span className={`pill pill-${info.tone}`}>{info.label}</span>
      {outcome.outcome === "booked" && (
        <small>{new Intl.NumberFormat("fr-FR").format(outcome.outcome_amount_tnd ?? 0)} TND{outcome.rental_cases ? ` · dossier ${outcome.rental_cases.reference}` : ""}</small>
      )}
      {outcome.outcome_note && <small className="outcome-note-text">« {outcome.outcome_note} »</small>}
    </span>
  );
}
