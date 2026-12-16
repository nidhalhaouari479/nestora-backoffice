import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Check, Circle, FileText, Search } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { loadLandlordRecords } from "@/lib/landlord-records";
import { LANDLORD_MODES, money } from "@/lib/landlord-shared";
import { eventStamp, loadContractEvents } from "@/lib/contract-events";
import { signContractDocuments } from "@/lib/storage";
import { casesWithVerifiedPayment, loadHouseFacts, loadMoveIns } from "@/lib/move-in";
import { STAGE_LABEL, emptyMoveIn, moveInChecks, moveInStage, type MoveInStage } from "@/lib/move-in-shared";
import { Flash } from "@/components/admin/Flash";
import { Select } from "@/components/admin/Select";
import { AppointmentForm, OnSiteForm, PreparationForms, RescheduleDialog, StudentJourneyForms } from "./MoveInForms";

export const metadata: Metadata = { title: "Contrat & emménagement" };

function normalize(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const longDate = (date: string | null) => (date
  ? new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`))
  : "Date à fixer");

const STEPS = [["Préparation", "Contrat avant le RDV"], ["Coordination", "Date et parties"], ["Sur place", "Signer + vérifier + remettre"], ["Terminé", "Contrat actif"]] as const;

// One appointment per student lease: sign the contract, inspect, check the inventory, hand over the keys.
export default async function MoveInPage({ searchParams }: PageProps<"/student-contracts/move-in">) {
  const staff = await requireStaff("student-contracts");
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q.trim() : "";
  const filter = typeof query.f === "string" ? query.f : "all";
  const canManage = staff.permissions.includes("landlords.manage");

  const supabase = await createSupabaseServerClient();
  const [records, { moveIns, missingTable }, staffResult] = await Promise.all([
    loadLandlordRecords(supabase, null),
    loadMoveIns(supabase),
    getSupabaseAdmin().from("staff_members").select("user_id, full_name").eq("is_active", true).order("full_name"),
  ]);
  const staffList = ((staffResult.data ?? []) as { user_id: string; full_name: string }[]).map((member) => ({ id: member.user_id, name: member.full_name }));
  const staffName = new Map(staffList.map((member) => [member.id, member.name]));

  // Leases waiting for their move-in (draft) and those already handled here.
  const cases = records.leases
    .filter((lease) => lease.status !== "cancelled" && (lease.status === "draft" || moveIns.has(lease.id)))
    .map((lease) => {
      const moveIn = moveIns.get(lease.id) ?? emptyMoveIn(lease.id);
      return { lease, moveIn, stage: moveInStage(moveIn) };
    });
  const paid = await casesWithVerifiedPayment(getSupabaseAdmin(), cases.map(({ lease }) => lease.rental_case_id ?? ""));

  const term = normalize(q);
  const visible = cases.filter(({ lease, stage }) => (filter === "all" || filter === stage)
    && (!term || normalize(`${lease.student_name} ${lease.listing_title} ${lease.reference} ${lease.landlord_name}`).includes(term)));
  const selected = cases.find(({ lease }) => lease.id === query.id) ?? visible[0] ?? null;
  const count = (stage: MoveInStage) => cases.filter((item) => item.stage === stage).length;
  const link = (id: string) => `/student-contracts/move-in?${new URLSearchParams({ ...(q ? { q } : {}), ...(filter !== "all" ? { f: filter } : {}), id }).toString()}`;

  const stats = [
    { tone: "sand", label: "Contrats liés à un dossier", value: cases.length, hint: "Réservation sécurisée" },
    { tone: "yellow", label: "Rendez-vous à confirmer", value: count("waiting"), hint: "Date à fixer avec les parties" },
    { tone: "blue", label: "Rendez-vous confirmés", value: count("confirmed"), hint: "Signature + remise le même jour" },
    { tone: "green", label: "Emménagements terminés", value: count("completed"), hint: "Contrat actif après remise" },
  ];

  return (
    <div className="page">
      <Link href="/student-contracts" className="page-back"><ArrowLeft size={15} aria-hidden="true" />Contrats étudiants</Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Contrats étudiants</p>
          <h2>Contrat & emménagement</h2>
          <p>Un seul rendez-vous pour signer le contrat, réaliser l’état des lieux, vérifier l’inventaire et remettre les clés.</p>
        </div>
      </div>
      <Flash saved={query.saved} />
      {missingTable && <p className="notice notice-error flash" role="alert">Emménagement indisponible : applique la migration 202611240001_contracts_history_move_in.sql.</p>}

      <ul className="kpi-grid kpi-4">
        {stats.map((stat) => <li key={stat.label} className={`kpi kpi-${stat.tone}`}><p>{stat.label}</p><strong>{stat.value}</strong><small>{stat.hint}</small></li>)}
      </ul>

      <div className="movein-layout">
        <aside className="panel movein-list">
          <header className="panel-header"><div><h3>Contrats étudiants</h3><p>Sélectionner un dossier de location.</p></div><span className="muted">{visible.length} dossier{visible.length > 1 ? "s" : ""}</span></header>
          <form className="movein-filters" role="search">
            <label className="filter-search">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">Rechercher</span>
              <input name="q" defaultValue={q} placeholder="Étudiant, maison, référence" />
            </label>
            <Select name="f" defaultValue={filter} aria-label="Statut">
              <option value="all">Tous les statuts</option>
              <option value="waiting">À coordonner</option>
              <option value="confirmed">Rendez-vous confirmé</option>
              <option value="completed">Terminé</option>
            </Select>
            <button type="submit" className="button-outline">Filtrer</button>
          </form>
          {visible.length === 0 ? <p className="panel-empty">{cases.length ? "Aucun dossier pour cette recherche." : "Aucun contrat étudiant en préparation. Crée un contrat « Brouillon » dans Contrats étudiants."}</p> : (
            <ul className="movein-rows">
              {visible.map(({ lease, moveIn, stage }) => (
                <li key={lease.id}>
                  <Link href={link(lease.id)} className="movein-row" aria-current={selected?.lease.id === lease.id ? "true" : undefined}>
                    <span className="movein-row-top"><strong>{lease.student_name}</strong><span className={`pill pill-${STAGE_LABEL[stage].tone}`}>{STAGE_LABEL[stage].label}</span></span>
                    <small className="mono">{lease.reference}</small>
                    <span>{lease.listing_title}</span>
                    <small>{longDate(moveIn.appointment_date)}{moveIn.appointment_time ? ` · ${moveIn.appointment_time}` : ""}</small>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {selected ? <MoveInDetail item={selected} paymentAuto={Boolean(selected.lease.rental_case_id && paid.has(selected.lease.rental_case_id))}
          staffList={staffList} staffName={staffName.get(selected.moveIn.staff_id ?? "") ?? "—"} canManage={canManage && !missingTable} /> : (
          <section className="panel"><p className="panel-empty">Sélectionne un dossier pour coordonner son emménagement.</p></section>
        )}
      </div>
    </div>
  );
}

type Item = { lease: Awaited<ReturnType<typeof loadLandlordRecords>>["leases"][number]; moveIn: ReturnType<typeof emptyMoveIn>; stage: MoveInStage };

async function MoveInDetail({ item, paymentAuto, staffList, staffName, canManage }: {
  item: Item; paymentAuto: boolean; staffList: { id: string; name: string }[]; staffName: string; canManage: boolean;
}) {
  const { lease, moveIn, stage } = item;
  const [events, drafts, houseFacts] = await Promise.all([
    loadContractEvents("lease", lease.id),
    signContractDocuments(moveIn.draft_documents.map((doc) => doc.path)),
    loadHouseFacts(await createSupabaseServerClient(), lease.listing_id),
  ]);
  const completed = stage === "completed";
  const confirmed = Boolean(moveIn.confirmed_at);
  const locked = !canManage || completed;
  const paymentOk = paymentAuto || moveIn.payment_verified;
  const checks = moveInChecks(moveIn, { paymentOk, signedDocument: Boolean(lease.document_url), houseFacts });
  const done = checks.filter(([, ok]) => ok).length;
  const step = completed ? 4 : confirmed ? 2 : moveIn.doc_ready ? 1 : 0;
  const lastDraft = moveIn.draft_documents.at(-1);

  return (
    <div className="panel-stack movein-detail">
      <section className="panel">
        <div className="movein-head">
          <div>
            <p className="muted mono">Contrat {lease.reference}{lease.rental_case_id ? " · lié à un dossier" : ""}</p>
            <h3>{lease.student_name}</h3>
            <p>{lease.listing_title} · {money(lease.monthly_rent_tnd)}/mois · {LANDLORD_MODES[lease.collected_by].short} · {lease.landlord_name}</p>
          </div>
          <div className="movein-badges">
            <span className={`pill pill-${STAGE_LABEL[stage].tone}`}>{STAGE_LABEL[stage].label}</span>
            <span className={`pill ${lease.status === "active" ? "pill-success" : "pill-warning"}`}>Contrat {lease.status === "active" ? "actif" : "non actif"}</span>
          </div>
        </div>

        <div className="appointment-banner">
          <div>
            <small>{confirmed ? "Un rendez-vous unique · confirmé avec les parties" : "Un rendez-vous unique · date à confirmer avec les parties"}</small>
            <strong>{longDate(moveIn.appointment_date)}{moveIn.appointment_time ? ` · ${moveIn.appointment_time}` : ""}</strong>
            <p>Signature du contrat · état des lieux · inventaire · remise des clés</p>
          </div>
          {!locked && (confirmed || moveIn.appointment_date) && (
            <RescheduleDialog key={`r-${lease.id}`} leaseId={lease.id} date={moveIn.appointment_date ?? ""} time={moveIn.appointment_time ?? ""} confirmed={confirmed} />
          )}
        </div>

        <ol className="process-steps">
          {STEPS.map(([title, hint], index) => (
            <li key={title} className={index < step ? "done" : index === step ? "current" : undefined}>
              <strong>{index + 1}. {title}</strong><small>{hint}</small>
            </li>
          ))}
        </ol>
      </section>

      <StudentJourneyPanel lease={lease} moveIn={moveIn} canManage={canManage} locked={locked} />

      <div className="two-cols">
        <section className="panel">
          <header className="panel-header">
            <div><h3>1. Préparation du contrat</h3><p>Le document est préparé avant le rendez-vous ; la signature a lieu sur place.</p></div>
            <span className={`pill ${moveIn.doc_ready ? "pill-success" : "pill-warning"}`}>{moveIn.doc_ready ? "Prêt pour le RDV" : "À préparer"}</span>
          </header>
          <dl className="aside-list">
            <div><dt>Réservation / paiement</dt><dd>{paymentOk ? "✓ Vérifiés" : "En attente"}</dd></div>
            <div><dt>Versions du contrat</dt><dd>{moveIn.draft_documents.length} version{moveIn.draft_documents.length > 1 ? "s" : ""}</dd></div>
            <div><dt>Dernier document</dt><dd>{lastDraft ? (drafts.get(lastDraft.path) ? <a href={drafts.get(lastDraft.path) ?? undefined} target="_blank" rel="noreferrer" className="text-link">{lastDraft.name}</a> : lastDraft.name) : "Non ajouté"}</dd></div>
          </dl>
          {moveIn.draft_documents.length > 1 && (
            <details className="versions">
              <summary>Toutes les versions</summary>
              <ol>{moveIn.draft_documents.map((doc, index) => <li key={doc.path}>{drafts.get(doc.path) ? <a href={drafts.get(doc.path) ?? undefined} target="_blank" rel="noreferrer" className="text-link">v{index + 1} · {doc.name}</a> : `v${index + 1} · ${doc.name}`}</li>)}</ol>
            </details>
          )}
          {canManage && <PreparationForms key={`p-${lease.id}`} leaseId={lease.id} ready={moveIn.doc_ready} hasDraft={moveIn.draft_documents.length > 0} locked={locked} />}
        </section>

        <section className="panel">
          <header className="panel-header">
            <div><h3>2. Rendez-vous d’emménagement</h3><p>Le même rendez-vous sert à toutes les formalités. Aucun second rendez-vous de signature.</p></div>
            <span className={`pill ${confirmed ? "pill-success" : "pill-warning"}`}>{confirmed ? "Confirmé" : "En coordination"}</span>
          </header>
          {moveIn.first_proposed_date && moveIn.first_proposed_date !== moveIn.appointment_date && (
            <p className="field-hint">Première date proposée : {longDate(moveIn.first_proposed_date)}</p>
          )}
          {confirmed && <p className="field-hint">Responsable sur place : <strong>{staffName}</strong></p>}
          <AppointmentForm key={`a-${lease.id}-${moveIn.confirmed_at ?? ""}`} leaseId={lease.id} staff={staffList} confirmed={confirmed} locked={locked} paymentAuto={paymentAuto}
            values={{ date: moveIn.appointment_date ?? "", time: moveIn.appointment_time ?? "", staffId: moveIn.staff_id ?? "", place: moveIn.place, studentAgreed: moveIn.student_agreed, landlordAgreed: moveIn.landlord_agreed, paymentVerified: moveIn.payment_verified }} />
        </section>
      </div>

      <section className="panel">
        <header className="panel-header">
          <div><h3>3. Sur place — un seul événement, le même jour</h3><p>{confirmed ? "Signature, état des lieux, inventaire et clés." : "S’ouvre une fois le rendez-vous confirmé."}</p></div>
          <span className={`pill ${completed ? "pill-success" : "pill-info"}`}>{completed ? "Terminé" : "À réaliser au rendez-vous"}</span>
        </header>
        <OnSiteForm key={`o-${lease.id}`} leaseId={lease.id} listingId={lease.listing_id} houseFacts={houseFacts} disabled={locked || !confirmed} signedName={lease.document_url ? "Contrat signé enregistré" : null} photoCount={moveIn.photo_paths.length}
          values={{
            studentSigned: moveIn.student_signed, landlordSigned: moveIn.landlord_signed, condition: moveIn.condition_items, equipment: moveIn.equipment_items, notes: moveIn.notes,
            studentAck: moveIn.student_inspection_ack, staffAck: moveIn.staff_inspection_ack, keys: moveIn.keys_count, keysAck: moveIn.keys_ack,
            houseChecks: moveIn.house_checks, remarks: moveIn.remarks,
          }}
          closing={(
            <div className="closing-check">
              <div className="step-subhead"><h4 className="step-subtitle">4. Contrôle de clôture</h4><span className="muted">{done}/{checks.length} vérifications</span></div>
              <p className="field-hint">Le contrat devient actif uniquement après le rendez-vous, la signature, l’inspection, l’inventaire et la remise des clés. Enregistre les saisies pour mettre la liste à jour.</p>
              <ul className="requirements">
                {checks.map(([label, ok]) => (
                  <li key={label} className={ok ? "ok" : undefined}>
                    {ok ? <Check size={15} aria-hidden="true" /> : <Circle size={15} aria-hidden="true" />}
                    <span>{label}</span><small>{ok ? "Terminé" : "À compléter"}</small>
                  </li>
                ))}
              </ul>
            </div>
          )} />
        {completed && (
          <p className="notice notice-teal completion-done"><Check size={16} aria-hidden="true" />Emménagement terminé · contrat actif. Signature, inspection et clés liées au {longDate(moveIn.appointment_date)}.
            {lease.document_url && <a href={lease.document_url} target="_blank" rel="noreferrer" className="text-link"><FileText size={14} aria-hidden="true" />Contrat signé</a>}
          </p>
        )}
      </section>

      <section className="panel">
        <header className="panel-header"><div><h3>Historique du dossier</h3><p>{events.length} événement{events.length > 1 ? "s" : ""}</p></div></header>
        {events.length === 0 ? <p className="panel-empty">Aucun événement enregistré.</p> : (
          <ol className="event-list">
            {events.map((event) => <li key={event.id}><strong>{event.message}</strong><small>{eventStamp(event.created_at)}{event.actor_name ? ` · ${event.actor_name}` : ""}</small></li>)}
          </ol>
        )}
      </section>
    </div>
  );
}

// What the student sees in the app (6 steps) and the team actions that move it forward.
function StudentJourneyPanel({ lease, moveIn, canManage, locked }: { lease: Item["lease"]; moveIn: Item["moveIn"]; canManage: boolean; locked: boolean }) {
  const available = moveIn.contract_version !== undefined;
  const version = moveIn.contract_version ?? 0;
  const items: [string, string, "success" | "warning" | "info" | "neutral"][] = [
    ["Contrat dans l’app", moveIn.contract_approved_at ? `Validé (v${version})` : moveIn.correction_message ? "Correction demandée"
      : moveIn.contract_decision === "accepted" ? `Accord étudiant sur la v${moveIn.contract_decision_version} · à valider`
        : moveIn.contract_decision === "changes" ? "Modifications demandées" : version > 0 ? `v${version} à relire par l’étudiant` : "Non partagé",
    moveIn.contract_approved_at ? "success" : moveIn.contract_decision === "accepted" || moveIn.correction_message ? "warning" : "neutral"],
    ["Date d’arrivée", moveIn.confirmed_at ? "Rendez-vous confirmé" : moveIn.arrival_decision === "accepted" ? "Acceptée par l’étudiant"
      : moveIn.arrival_decision === "rejected" ? "Refusée par l’étudiant" : moveIn.arrival_proposed_at ? "Proposée · réponse attendue" : "Non proposée",
    moveIn.confirmed_at ? "success" : moveIn.arrival_decision === "rejected" ? "warning" : moveIn.arrival_decision === "accepted" ? "info" : "neutral"],
    ["Clés (déclaration étudiant)", moveIn.student_keys_received_at ? `Réception déclarée le ${eventStamp(moveIn.student_keys_received_at)}` : "Non déclarée",
      moveIn.student_keys_received_at ? "success" : "neutral"],
  ];
  return (
    <section className="panel">
      <header className="panel-header">
        <div><h3>Parcours étudiant (app)</h3><p>Ce que l’étudiant voit dans Mon logement › Emménagement. Le solde se vérifie dans « Paiements de réservation ».</p></div>
        {lease.rental_case_id ? null : <span className="pill pill-warning">Contrat non lié à un dossier</span>}
      </header>
      {!available ? <p className="panel-empty">Parcours étudiant indisponible : applique la migration 202612080030_move_in_journey.sql.</p> : (
        <div className="panel-pad">
          <dl className="aside-list">
            {items.map(([label, value, tone]) => <div key={label}><dt>{label}</dt><dd><span className={`pill pill-${tone}`}>{value}</span></dd></div>)}
          </dl>
          {canManage && (
            <StudentJourneyForms key={`j-${lease.id}-${version}-${moveIn.arrival_proposed_at ?? ""}-${moveIn.correction_at ?? ""}`} leaseId={lease.id} locked={locked}
              values={{
                draftCount: moveIn.draft_documents.length, contractVersion: version, decision: moveIn.contract_decision ?? null,
                decisionVersion: moveIn.contract_decision_version ?? null, changeRequest: moveIn.contract_change_request ?? null,
                approved: Boolean(moveIn.contract_approved_at), correction: moveIn.correction_message ?? null,
                appointmentDate: moveIn.appointment_date ?? "", proposed: Boolean(moveIn.arrival_proposed_at), arrivalDecision: moveIn.arrival_decision ?? null,
                arrivalAlternative: moveIn.arrival_alternative ?? null, arrivalNote: moveIn.arrival_note ?? null, confirmed: Boolean(moveIn.confirmed_at),
              }} />
          )}
        </div>
      )}
    </section>
  );
}
