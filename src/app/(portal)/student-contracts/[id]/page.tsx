import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText, KeyRound } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadLandlordRecords, studentContacts } from "@/lib/landlord-records";
import { loadMoveIn } from "@/lib/move-in";
import { eventStamp, loadContractEvents } from "@/lib/contract-events";
import { CONTRACT_STATUS, LANDLORD_MODES, dayLabel, money, periodLabel, rate } from "@/lib/landlord-shared";
import { ModePill, Pill } from "@/components/landlord/Records";
import { ContractErrorNotice, ContractStatusForm, DocumentUploadForm } from "@/components/landlord/TeamActions";
import { Flash } from "@/components/admin/Flash";
import { LeaseTermsDialog } from "./LeaseTermsDialog";

export const metadata: Metadata = { title: "Contrat étudiant" };

// One lease with a student: details, status, signed document, move-in and history.
export default async function StudentContractPage({ params, searchParams }: PageProps<"/student-contracts/[id]">) {
  const staff = await requireStaff("student-contracts");
  const { id } = await params;
  const query = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: row } = await supabase.from("lease_contracts").select("landlord_id").eq("id", id).maybeSingle();
  if (!row) notFound();
  const landlordId = (row as { landlord_id: string }).landlord_id;

  const [records, events, moveIn, client] = await Promise.all([
    loadLandlordRecords(supabase, landlordId),
    loadContractEvents("lease", id),
    loadMoveIn(supabase, id).catch(() => null),
    supabase.from("landlords").select("id, full_name, reference, phone, email, management_mode").eq("id", landlordId).maybeSingle(),
  ]);
  const lease = records.leases.find((item) => item.id === id);
  if (!lease) notFound();
  const landlord = client.data as { id: string; full_name: string; reference: string; phone: string | null; email: string | null } | null;
  const contact = lease.student_id ? (await studentContacts([lease.student_id], "direct")).get(lease.student_id) : undefined;
  const details = contact?.details;

  const canManage = staff.permissions.includes("landlords.manage");
  const info = LANDLORD_MODES[lease.collected_by];
  const back = `/student-contracts/${lease.id}`;
  const readOnly = lease.status === "ended" || lease.status === "cancelled";
  const partner = Number(lease.partner_discount_pct ?? 0) > 0;

  const fields: [string, string][] = [
    ["Maison", lease.listing_title],
    ["Type de client", info.label],
    ["Loyer étudiant", `${money(lease.monthly_rent_tnd)} / mois`],
    ...(lease.owner_rent_tnd !== undefined ? [["Loyer saisi (part du client)", `${money(lease.owner_rent_tnd)} / mois`] as [string, string]] : []),
    ...(partner ? [["Réduction faculté partenaire", `−${rate(Number(lease.partner_discount_pct))} pendant ${lease.partner_discount_months} mois`] as [string, string]] : []),
    ["Caution", money(lease.deposit_tnd)],
    ["Période", periodLabel(lease.start_date, lease.end_date)],
    ["Signé le", dayLabel(lease.signed_on)],
    ["Signature", info.signer],
  ];

  return (
    <div className="page">
      <Link href="/student-contracts" className="page-back"><ArrowLeft size={15} aria-hidden="true" />Retour aux contrats</Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Contrats étudiants</p>
          <h2 className="heading-with-pill">Contrat étudiant · {lease.reference} <Pill status={CONTRACT_STATUS[lease.status]} /></h2>
          <p>{lease.student_name} · {lease.listing_title} · {lease.landlord_name ?? "Client"}</p>
        </div>
        {((canManage && !readOnly) || lease.status === "draft" || moveIn) && (
          <div className="page-actions">
            {canManage && !readOnly && (
              <LeaseTermsDialog lease={{
                id: lease.id, status: lease.status, student_name: lease.student_name, student_phone: lease.student_phone,
                owner_rent_tnd: lease.owner_rent_tnd ?? lease.monthly_rent_tnd, deposit_tnd: lease.deposit_tnd,
                start_date: lease.start_date, end_date: lease.end_date, signed_on: lease.signed_on, notes: lease.notes,
              }} />
            )}
            {(lease.status === "draft" || moveIn) && (
              <Link href={`/student-contracts/move-in?id=${lease.id}`} className="button-dark"><KeyRound size={16} aria-hidden="true" />Emménagement</Link>
            )}
          </div>
        )}
      </div>
      <Flash saved={query.saved} />
      <ContractErrorNotice error={query.error} />

      <div className="panel-grid">
        <div className="panel-stack">
          <section className="panel table-panel">
            <header className="panel-header table-panel-header">
              <div><h3>Bail</h3><p>Conditions enregistrées pour ce contrat.</p></div>
              <span className="mono muted">{lease.reference}</span>
            </header>
            <dl className="info-list">
              {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
            <div className="panel-pad">
              <p className="notice notice-info">{info.rentFlow}</p>
              {lease.notes && <p className="detail-note"><span>Notes</span>{lease.notes}</p>}
            </div>
          </section>

          <section className="panel">
            <header className="panel-header">
              <div><h3>Document signé</h3><p>Obligatoire pour mettre le contrat « En vigueur ».</p></div>
            </header>
            <div className="doc-box">
              <span className="doc-icon"><FileText size={18} aria-hidden="true" /></span>
              <div>
                <strong>{lease.document_url ? "Contrat signé" : "Aucun contrat signé joint"}</strong>
                <small>{lease.document_url ? `Document associé · ${lease.reference}` : "Ajouter un document avant la mise en vigueur"}</small>
              </div>
              {lease.document_url && <a href={lease.document_url} target="_blank" rel="noreferrer" className="button-outline">Ouvrir</a>}
            </div>
            {canManage && !readOnly && (
              <div className="doc-actions">
                <DocumentUploadForm kind="lease" landlordId={lease.landlord_id} id={lease.id} returnTo={back} hasDocument={Boolean(lease.document_url)} />
                <span className="field-hint">PDF, JPG ou PNG · max 10 Mo</span>
              </div>
            )}
          </section>

          <section className="panel">
            <header className="panel-header"><div><h3>Historique</h3><p>Décisions liées à ce contrat.</p></div></header>
            {events.length === 0 ? <p className="panel-empty">Aucun événement enregistré.</p> : (
              <ol className="event-list">
                {events.map((event) => (
                  <li key={event.id}><strong>{event.message}</strong><small>{eventStamp(event.created_at)}{event.actor_name ? ` · ${event.actor_name}` : ""}</small></li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <div className="panel-stack">
          {canManage && (
            <section className="panel">
              <header className="panel-header"><div><h3>Statut</h3><p>« En vigueur » demande le document signé.</p></div></header>
              <div className="panel-pad">
                <ContractStatusForm kind="lease" landlordId={lease.landlord_id} id={lease.id} status={lease.status} returnTo={back} />
              </div>
            </section>
          )}

          <section className="panel">
            <header className="panel-header"><div><h3>Étudiant</h3><p>Coordonnées complètes (vue équipe).</p></div></header>
            <dl className="aside-list">
              <div><dt>Nom</dt><dd>{contact?.name || lease.student_name}</dd></div>
              <div><dt>Téléphone</dt><dd>{contact?.phone || lease.student_phone || "—"}</dd></div>
              <div><dt>Email</dt><dd>{details?.email || "—"}</dd></div>
              <div><dt>Faculté</dt><dd>{details?.university || "—"}</dd></div>
              {details?.channel && <div><dt>Contact préféré</dt><dd>{details.channel}</dd></div>}
            </dl>
          </section>

          <section className="panel">
            <header className="panel-header"><div><h3>Client associé</h3><p>Propriétaire de la maison.</p></div></header>
            <div className="mini-client">
              <span className="sidebar-avatar">{(landlord?.full_name ?? lease.landlord_name ?? "CL").slice(0, 2).toUpperCase()}</span>
              <div><strong>{landlord?.full_name ?? lease.landlord_name ?? "Client"}</strong><small className="mono">{landlord?.reference ?? lease.landlord_reference}</small></div>
            </div>
            <dl className="aside-list">
              <div><dt>Type</dt><dd><ModePill mode={lease.collected_by} /></dd></div>
              <div><dt>Contact</dt><dd>{landlord?.phone ?? "—"}</dd></div>
              <div><dt>Email</dt><dd>{landlord?.email ?? "—"}</dd></div>
            </dl>
            <Link href={`/landlords/${lease.landlord_id}`} className="button-outline full-width">Consulter la fiche client</Link>
          </section>
        </div>
      </div>
    </div>
  );
}
