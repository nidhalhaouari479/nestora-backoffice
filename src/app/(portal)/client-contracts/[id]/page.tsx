import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, FileText, PenLine, Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getLandlord, getClientCommissionPct, getListingMarkupPct } from "@/lib/catalog";
import { todayInTunis } from "@/lib/calendar";
import { loadLandlordRecords } from "@/lib/landlord-records";
import { eventStamp, loadContractEvents } from "@/lib/contract-events";
import { CONTRACT_STATUS, LANDLORD_MODES, dayLabel, ratesLabel } from "@/lib/landlord-shared";
import { Pill } from "@/components/landlord/Records";
import { ClientContractDialog, ClientContractDocumentDialog, EndClientContractDialog, type ContractClientOption } from "@/components/landlord/ClientContractDialogs";
import { Flash } from "@/components/admin/Flash";

export const metadata: Metadata = { title: "Contrat client" };

export default async function ClientContractPage({ params, searchParams }: PageProps<"/client-contracts/[id]">) {
  const staff = await requireStaff("client-contracts");
  const { id } = await params;
  const query = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: row } = await supabase.from("landlord_contracts").select("landlord_id").eq("id", id).maybeSingle();
  if (!row) notFound();
  const landlordId = (row as { landlord_id: string }).landlord_id;

  const [landlord, records, events, markupPct, houses] = await Promise.all([
    getLandlord(landlordId),
    loadLandlordRecords(supabase, landlordId),
    loadContractEvents("client", id),
    getListingMarkupPct(),
    supabase.from("listings").select("id", { count: "exact", head: true }).eq("landlord_id", landlordId),
  ]);
  const contract = records.contracts.find((item) => item.id === id);
  if (!landlord || !contract) notFound();

  const canManage = staff.permissions.includes("landlords.manage");
  const info = LANDLORD_MODES[contract.management_mode];
  const active = records.contracts.find((item) => item.status === "active");
  const client: ContractClientOption = { id: landlord.id, name: landlord.full_name, reference: landlord.reference, mode: landlord.management_mode, activeReference: active?.reference ?? null };
  const editable = {
    id: contract.id, landlord_id: landlord.id, reference: contract.reference, start_date: contract.start_date, end_date: contract.end_date,
    signed_on: contract.signed_on, notes: contract.notes, hasDocument: Boolean(contract.document_url),
  };
  const today = todayInTunis();
  const clientPct = await getClientCommissionPct();
  const readOnly = contract.status === "ended" || contract.status === "cancelled";

  const fields: [string, string][] = [
    ["Client", landlord.full_name],
    ["Type de gestion", info.label],
    ["Part AlmaDwell", `${ratesLabel(contract.commission_rate, contract.client_commission_rate)} · Réglages au moment de la création`],
    ["Début / prise d’effet", dayLabel(contract.start_date)],
    ["Fin (optionnelle)", dayLabel(contract.end_date)],
    ["Signé le", dayLabel(contract.signed_on)],
  ];

  return (
    <div className="page">
      <Link href="/client-contracts" className="page-back"><ArrowLeft size={15} aria-hidden="true" />Retour aux contrats</Link>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Contrats clients</p>
          <h2 className="heading-with-pill">Contrat client · {contract.reference} <Pill status={CONTRACT_STATUS[contract.status]} /></h2>
          <p>{landlord.full_name} · {info.label} · Accord commercial AlmaDwell</p>
        </div>
        {canManage && (
          <div className="page-actions">
            {contract.status === "draft" && (
              <>
                <ClientContractDialog variant="activate" clients={[client]} contract={editable} markupPct={markupPct} clientPct={clientPct} today={today} label={<><Check size={16} aria-hidden="true" />Mettre en vigueur</>} buttonClass="button-dark" />
                <ClientContractDialog variant="edit" clients={[client]} contract={editable} markupPct={markupPct} clientPct={clientPct} today={today} label={<><PenLine size={16} aria-hidden="true" />Modifier</>} />
              </>
            )}
            {contract.status === "active" && (
              <>
                <ClientContractDialog variant="create" clients={[client]} defaultClientId={landlord.id} markupPct={markupPct} clientPct={clientPct} today={today} label={<><Plus size={16} aria-hidden="true" />Nouvel accord</>} />
                <EndClientContractDialog id={contract.id} />
              </>
            )}
          </div>
        )}
      </div>
      <Flash saved={query.saved} />

      <div className="panel-grid">
        <div className="panel-stack">
          <section className="panel table-panel">
            <header className="panel-header table-panel-header">
              <div><h3>Accord commercial</h3><p>Informations contractuelles enregistrées pour ce propriétaire.</p></div>
              <span className="mono muted">{contract.reference}</span>
            </header>
            <dl className="info-list">
              {fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
            <div className="panel-pad">
              <p className="notice notice-info">
                {contract.management_mode === "delegated"
                  ? "Mandat AlmaDwell : le propriétaire confie l’encaissement du loyer à AlmaDwell, qui conserve sa part et reverse la somme prévue au contrat. Ce taux est distinct du suivi des paiements dans Finances."
                  : "Client responsable : le propriétaire encaisse directement le loyer et verse la commission contractuelle à AlmaDwell. Les encaissements et commissions sont suivis dans Finances."}
              </p>
              {contract.end_reason && <p className="detail-note"><span>Motif de fin</span>{contract.end_reason}</p>}
              {contract.notes && <p className="detail-note"><span>Notes</span>{contract.notes}</p>}
            </div>
          </section>

          <section className="panel">
            <header className="panel-header">
              <div><h3>Document signé</h3><p>Pièce contractuelle associée à ce seul contrat.</p></div>
            </header>
            <div className="doc-box">
              <span className="doc-icon"><FileText size={18} aria-hidden="true" /></span>
              <div>
                <strong>{contract.document_url ? "Contrat signé" : "Aucun contrat signé joint"}</strong>
                <small>{contract.document_url ? `Document associé · ${contract.reference}` : "Ajouter un document avant la mise en vigueur"}</small>
              </div>
              {contract.document_url && <a href={contract.document_url} target="_blank" rel="noreferrer" className="button-outline">Ouvrir</a>}
            </div>
            {canManage && !readOnly && (
              <div className="doc-actions">
                <ClientContractDocumentDialog id={contract.id} hasDocument={Boolean(contract.document_url)} />
                <span className="field-hint">PDF, JPG ou PNG · max 10 Mo</span>
              </div>
            )}
          </section>

          <section className="panel table-panel">
            <header className="panel-header table-panel-header">
              <div><h3>Historique des contrats de ce client</h3><p>Les anciens accords restent consultables après remplacement.</p></div>
              <span className="muted">{records.contracts.length} contrat{records.contracts.length > 1 ? "s" : ""}</span>
            </header>
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Référence</th><th>Prise d’effet</th><th>Taux</th><th>Statut</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {records.contracts.map((item) => (
                    <tr key={item.id} aria-current={item.id === contract.id ? "true" : undefined}>
                      <td className="mono">{item.reference}</td>
                      <td className="nowrap">{dayLabel(item.start_date)}</td>
                      <td className="nowrap">{ratesLabel(item.commission_rate, item.client_commission_rate)}</td>
                      <td><Pill status={CONTRACT_STATUS[item.status]} /></td>
                      <td className="table-actions">{item.id === contract.id ? <span className="muted">Affiché</span> : <Link href={`/client-contracts/${item.id}`} className="button-outline">Ouvrir</Link>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <div className="panel-stack">
          <section className="panel">
            <header className="panel-header"><div><h3>Client associé</h3><p>Informations de référence.</p></div></header>
            <div className="mini-client">
              <span className="sidebar-avatar">{landlord.full_name.slice(0, 2).toUpperCase()}</span>
              <div><strong>{landlord.full_name}</strong><small className="mono">{landlord.reference}</small></div>
            </div>
            <dl className="aside-list">
              <div><dt>Type</dt><dd>{LANDLORD_MODES[landlord.management_mode].label}</dd></div>
              <div><dt>Maisons</dt><dd>{houses.count ?? 0}</dd></div>
              <div><dt>Contact</dt><dd>{landlord.phone}</dd></div>
              <div><dt>Email</dt><dd>{landlord.email ?? "—"}</dd></div>
            </dl>
            <Link href={`/landlords/${landlord.id}`} className="button-outline full-width">Consulter la fiche client</Link>
          </section>

          <section className="panel">
            <header className="panel-header"><div><h3>Historique administratif</h3><p>Décisions liées à cet accord.</p></div></header>
            {events.length === 0 ? <p className="panel-empty">Aucun événement enregistré.</p> : (
              <ol className="event-list">
                {events.map((event) => (
                  <li key={event.id}><strong>{event.message}</strong><small>{eventStamp(event.created_at)}{event.actor_name ? ` · ${event.actor_name}` : ""}</small></li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
