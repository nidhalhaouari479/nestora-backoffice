import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Check, CircleCheck, Clock, Info, Lock, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { todayInTunis } from "@/lib/calendar";
import { APPROVER_ROLES, CASE_KIND, CASE_STATUS, day, dayTime, normalize, tnd2, type CaseStatus } from "@/lib/finance-shared";
import { loadFinanceEvents, studentNames } from "@/lib/finance";
import { Pill } from "@/components/landlord/Records";
import { Flash } from "@/components/admin/Flash";
import { Select } from "@/components/admin/Select";
import { ApproveDialog, DecideDialog, DecisionRows, ExecuteDialog, NewCaseDialog, OriginPaymentDialog, RefuseDialog, type CaseView, type PaymentOption } from "./RefundDialogs";

export const metadata: Metadata = { title: "Remboursements & corrections" };

const FILTERS = [["all", "Tous les statuts"], ["review", "À examiner"], ["pending", "À approuver"], ["approved", "À exécuter"], ["done", "Terminés"], ["refused", "Refusés"]] as const;
const STEPS = ["Décision", "Approbation", "Exécution", "Clôture"];
const CONTRACT: Record<string, string> = { draft: "En préparation", active: "En vigueur", ended: "Terminé", cancelled: "Annulé" };

type PaymentRow = {
  id: string; reference: string; amount_tnd: number; verified_amount_tnd: number | null; expected_tnd: number | null; recipient: string | null;
  method: string | null; bank_reference: string | null; transaction_date: string | null; review_status: string | null; rental_case_id: string | null;
  student_id: string | null; payer_name: string | null;
  listings: { title: string } | null; rental_cases: { reference: string; status: string; student_name: string } | null;
};
type CaseRow = {
  id: string; reference: string; payment_id: string; kind: "refund" | "correction"; status: CaseStatus; origin: string; reason: string;
  decision_kind: string | null; refund_tnd: number | null; retained_tnd: number | null; corrected_tnd: number | null; decision_note: string | null;
  maker_id: string | null; maker_name: string | null; approver_name: string | null; execution_amount_tnd: number | null; created_at: string;
};

// Examiner les paiements liés à une annulation ou une erreur, approuver la décision, puis constater l'exécution réelle.
export default async function RefundsPage({ searchParams }: PageProps<"/refunds">) {
  const staff = await requireStaff("refunds");
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q.trim() : "";
  const filter = typeof query.f === "string" && FILTERS.some(([key]) => key === query.f) ? query.f : "all";
  const canManage = staff.permissions.includes("payments.approve");
  const isApprover = APPROVER_ROLES.includes(staff.role);

  const admin = getSupabaseAdmin();
  const [casesResult, paymentsResult] = await Promise.all([
    admin.from("finance_cases").select("id, reference, payment_id, kind, status, origin, reason, decision_kind, refund_tnd, retained_tnd, corrected_tnd, decision_note, maker_id, maker_name, approver_name, execution_amount_tnd, created_at").order("created_at", { ascending: false }).limit(500),
    admin.from("payments").select("id, reference, amount_tnd, verified_amount_tnd, expected_tnd, recipient, method, bank_reference, transaction_date, review_status, rental_case_id, student_id, payer_name, listings(title), rental_cases(reference, status, student_name)")
      .in("review_status", ["verified", "refunded"]).order("submitted_at", { ascending: false }).limit(1000),
  ]);
  const cases = (casesResult.data ?? []) as CaseRow[];
  const payments = (paymentsResult.data ?? []) as unknown as PaymentRow[];
  const paymentMap = new Map(payments.map((payment) => [payment.id, payment]));
  const [names, leaseResult] = await Promise.all([
    studentNames(payments.map((payment) => payment.student_id)),
    admin.from("lease_contracts").select("rental_case_id, status").in("rental_case_id", payments.map((payment) => payment.rental_case_id).filter((id): id is string => Boolean(id))),
  ]);
  const leaseStatus = new Map(((leaseResult.data ?? []) as { rental_case_id: string; status: string }[]).map((row) => [row.rental_case_id, row.status]));
  const who = (payment: PaymentRow | undefined) => (payment?.student_id && names.get(payment.student_id)?.name) || payment?.rental_cases?.student_name || payment?.payer_name || "Étudiant";

  const items = cases.map((row) => {
    const payment = paymentMap.get(row.payment_id);
    const view: CaseView = {
      id: row.id, reference: row.reference, kind: row.kind, paymentRef: payment?.reference ?? "—", booking: payment?.rental_cases?.reference ?? "—", student: who(payment),
      amount: Number(payment?.verified_amount_tnd ?? payment?.amount_tnd ?? 0), expected: Number(payment?.expected_tnd ?? payment?.amount_tnd ?? 0),
      collector: payment?.recipient === "landlord" ? "Propriétaire" : "AlmaDwell", method: payment?.method ?? null, bankRef: payment?.bank_reference ?? null,
      date: payment?.transaction_date ? day(payment.transaction_date) : null,
      decision: row.decision_kind ? { kind: row.decision_kind, refund: row.refund_tnd, retained: row.retained_tnd, corrected: row.corrected_tnd, note: row.decision_note } : null,
      approver: row.approver_name,
    };
    return { row, payment, view, property: payment?.listings?.title ?? "Maison", contract: payment?.rental_case_id ? CONTRACT[leaseStatus.get(payment.rental_case_id) ?? ""] ?? "Non activé" : "Non activé" };
  });

  const term = normalize(q);
  const visible = items.filter((item) => (filter === "all" || item.row.status === filter)
    && (!term || normalize(`${item.row.reference} ${item.view.paymentRef} ${item.view.booking} ${item.view.student} ${item.property} ${CASE_KIND[item.row.kind]}`).includes(term)));
  const selected = items.find((item) => item.row.id === query.id) ?? visible[0] ?? null;
  const events = selected ? (await loadFinanceEvents("finance_case", [selected.row.id])).get(selected.row.id) ?? [] : [];
  const count = (status: CaseStatus) => cases.filter((row) => row.status === status).length;
  const listQuery = new URLSearchParams({ ...(q ? { q } : {}), ...(filter !== "all" ? { f: filter } : {}) });
  const link = (id: string) => `/refunds?${new URLSearchParams({ ...Object.fromEntries(listQuery), id }).toString()}`;
  const returnTo = `/refunds?${listQuery.toString()}`;

  const openPayments = new Set(cases.filter((row) => ["review", "pending", "approved"].includes(row.status)).map((row) => row.payment_id));
  const options: PaymentOption[] = payments.filter((payment) => payment.review_status === "verified" && !openPayments.has(payment.id)).map((payment) => ({
    id: payment.id,
    label: `${payment.reference} · ${who(payment)} · ${tnd2(Number(payment.verified_amount_tnd ?? payment.amount_tnd))} · ${payment.recipient === "landlord" ? "Propriétaire" : "AlmaDwell"}${payment.rental_cases?.status === "cancelled" ? " · dossier annulé" : ""}`,
  }));

  const kpis = [
    { tone: "yellow", icon: AlertTriangle, label: "À examiner", value: count("review"), hint: "Décision financière à définir" },
    { tone: "blue", icon: Clock, label: "À approuver", value: count("pending"), hint: "Validation du responsable attendue" },
    { tone: "pink", icon: RefreshCw, label: "À exécuter", value: count("approved"), hint: "Décision approuvée, exécution à prouver" },
    { tone: "green", icon: Check, label: "Terminés", value: count("done"), hint: "Traitement justifié et clôturé" },
  ];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h2>Remboursements & corrections</h2>
          <p>Examiner les paiements liés à une annulation ou une erreur, approuver la décision, puis constater l&apos;exécution réelle.</p>
        </div>
        {canManage && <NewCaseDialog options={options} returnTo={returnTo} />}
      </div>
      <Flash saved={query.saved} />
      {casesResult.error && <p className="notice notice-error flash" role="alert">Remboursements indisponibles : applique la migration 202611240002_finance_operations.sql.</p>}

      <ul className="kpi-grid kpi-4">
        {kpis.map((kpi) => (
          <li key={kpi.label} className={`kpi kpi-${kpi.tone}`}>
            <span className="kpi-icon"><kpi.icon size={18} aria-hidden="true" /></span>
            <p>{kpi.label}</p><strong>{kpi.value}</strong><small>{kpi.hint}</small>
          </li>
        ))}
      </ul>

      <div className="fin-split">
        <aside className="panel fin-list">
          <header className="panel-header">
            <div><h3>Dossiers à traiter</h3><p>Remboursements et corrections liés à un paiement existant</p></div>
            <span className="count-chip">{visible.length} dossier{visible.length > 1 ? "s" : ""}</span>
          </header>
          <form className="fin-filters" role="search">
            <label className="filter-search">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">Rechercher une demande</span>
              <input name="q" defaultValue={q} placeholder="Étudiant, dossier ou référence" />
            </label>
            <Select name="f" defaultValue={filter} aria-label="Filtrer par statut" autoSubmit>
              {FILTERS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          </form>
          {visible.length === 0 ? <p className="panel-empty">Aucune demande pour ces filtres.</p> : (
            <ul className="fin-items">
              {visible.map((item) => (
                <li key={item.row.id}>
                  <Link href={link(item.row.id)} className="fin-item" aria-current={selected?.row.id === item.row.id ? "true" : undefined} scroll={false}>
                    <span className="fin-item-top"><small className="mono">{item.row.reference} · {item.view.paymentRef}</small><Pill status={CASE_STATUS[item.row.status]} /></span>
                    <strong>{item.view.student} · {CASE_KIND[item.row.kind]}</strong>
                    <span className="fin-item-sub">{item.view.booking} · {item.property}</span>
                    <span className="fin-item-foot"><b>{tnd2(item.view.amount)}</b><small>{day(item.row.created_at)}</small></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="panel fin-detail" aria-label="Détail du dossier financier">
          <header className="panel-header"><div><h3>Détail du dossier financier</h3><p>Décision, validation et traçabilité</p></div></header>
          {!selected ? <p className="panel-empty">Sélectionnez un dossier.</p> : (
            <CaseDetail item={selected} events={events} canManage={canManage} isApprover={isApprover} isMaker={selected.row.maker_id === staff.userId}
              returnTo={link(selected.row.id)} today={todayInTunis()} />
          )}
        </section>
      </div>
      <p className="page-footnote"><Info size={13} aria-hidden="true" /> Aucun transfert n’est déclenché depuis cette interface : chaque remboursement ou ajustement est effectué par la banque, puis constaté ici avec sa référence.</p>
    </div>
  );
}

type Item = { row: CaseRow; payment: PaymentRow | undefined; view: CaseView; property: string; contract: string };

function CaseDetail({ item, events, canManage, isApprover, isMaker, returnTo, today }: {
  item: Item; events: { id: string; action: string; note: string | null; actor_name: string | null; created_at: string }[];
  canManage: boolean; isApprover: boolean; isMaker: boolean; returnTo: string; today: string;
}) {
  const { row, view } = item;
  const status = row.status;
  const active = { review: 0, pending: 1, approved: 2, done: 4, refused: 1 }[status];
  const d = view.decision;
  const done = status === "done";
  const refundAmount = Number(d?.refund ?? 0);

  return (
    <>
      <div className="fin-hero">
        <div className="fin-hero-top">
          <div>
            <small className="fin-eyebrow">{row.reference} · {CASE_KIND[row.kind]}</small>
            <h3>{view.student} <span className="muted">/</span> {view.booking}</h3>
            <p>{item.property} · Paiement {view.paymentRef}</p>
          </div>
          <Pill status={CASE_STATUS[status]} />
        </div>
      </div>
      <dl className="fin-tiles">
        <div><dt>Paiement d’origine</dt><dd>{view.paymentRef}</dd></div>
        <div><dt>Montant confirmé</dt><dd>{tnd2(view.amount)}</dd></div>
        <div><dt>Fonds détenus par</dt><dd>{view.collector}</dd></div>
        <div><dt>Contrat</dt><dd>{item.contract}</dd></div>
      </dl>

      {done ? (
        <p className="fin-band band-ok"><CircleCheck size={16} aria-hidden="true" /><span><b>Traitement terminé et enregistré</b> {row.reason} La preuve d’exécution est enregistrée.</span></p>
      ) : (
        <p className={`fin-band ${view.collector === "Propriétaire" ? "band-info" : "band-wait"}`}>
          {view.collector === "Propriétaire" ? <Info size={16} aria-hidden="true" /> : <AlertTriangle size={16} aria-hidden="true" />}
          <span><b>{row.origin}</b><br />{row.reason}</span>
        </p>
      )}

      <div className="fin-section">
        <h4>Étapes du traitement</h4>
        <ol className="fin-steps">
          {STEPS.map((label, index) => {
            const complete = index < active || done;
            const current = !done && index === active;
            return <li key={label} className={complete ? "done" : current ? "current" : ""}><span>{complete ? <Check size={12} aria-hidden="true" /> : index + 1}</span>{label}</li>;
          })}
        </ol>
      </div>

      <div className="fin-two">
        <div className="fin-card">
          <h5>Décision financière</h5>
          {d ? <DecisionRows item={view} /> : (
            <p className="fin-band band-wait"><Clock size={16} aria-hidden="true" /><span><b>Traitement à définir</b><br />La somme payée ne doit pas être remboursée, conservée ou corrigée sans décision et approbation enregistrées.</span></p>
          )}
        </div>
        <div className="fin-card">
          <h5>Impact sur le dossier</h5>
          <dl className="fin-rows">
            {!d && <>
              <div><dt>Montant reçu vérifié</dt><dd>{tnd2(view.amount)}</dd></div>
              <div><dt>À rembourser / corriger</dt><dd>Non décidé</dd></div>
              <div><dt>Règlement propriétaire</dt><dd>À examiner</dd></div>
            </>}
            {d && d.kind !== "correction" && <>
              <div><dt>Net conservé après traitement</dt><dd>{done ? tnd2(d.retained) : `Prévision : ${tnd2(d.retained)}`}</dd></div>
              <div><dt>Montant remboursé</dt><dd className={done ? "pos" : ""}>{done ? tnd2(d.refund) : `À exécuter : ${tnd2(d.refund)}`}</dd></div>
              <div><dt>Règlement propriétaire</dt><dd>{done ? "Ajustement enregistré" : "À recalculer après exécution"}</dd></div>
            </>}
            {d && d.kind === "correction" && <>
              <div><dt>Montant réel du paiement</dt><dd>{done ? tnd2(d.corrected) : "En attente de validation"}</dd></div>
              <div><dt>Solde restant à couvrir</dt><dd>{done ? tnd2(Math.max(0, view.expected - Number(d.corrected))) : "Calcul après correction"}</dd></div>
              <div><dt>Règlement propriétaire</dt><dd>{done ? "Révision enregistrée" : "À vérifier après validation"}</dd></div>
            </>}
          </dl>
        </div>
      </div>

      <p className="fin-band band-neutral"><ShieldCheck size={16} aria-hidden="true" /><span><b>Traçabilité obligatoire</b><br />Le paiement initial ({view.bankRef ?? view.paymentRef}) reste conservé. Toute correction crée un ajustement séparé. Le dossier ne passe à « Terminé » qu’après contrôle de l’exécution réelle.</span></p>

      {status === "approved" && d && (
        <p className="fin-band band-info"><Info size={16} aria-hidden="true" /><span><b>Prochaine action :</b> {d.kind === "correction"
          ? "contrôler les pièces et enregistrer la différence vérifiée."
          : refundAmount > 0 ? `enregistrer une preuve de remboursement de ${tnd2(refundAmount)} par ${view.collector}.` : "constater la décision de conservation sans enregistrer de remboursement bancaire."}</span></p>
      )}

      <footer className="fin-footer">
        <OriginPaymentDialog item={view} />
        <div className="fin-footer-actions">
          {status === "review" && canManage && <DecideDialog item={view} returnTo={returnTo} />}
          {status === "pending" && (!isApprover || isMaker || !canManage ? (
            <button type="button" className="button-outline" disabled title={isMaker ? "Le proposant ne peut pas approuver sa propre demande." : "Réservé au responsable finances"}>
              <Lock size={15} aria-hidden="true" />En attente du responsable
            </button>
          ) : (
            <>
              <RefuseDialog item={view} returnTo={returnTo} />
              <ApproveDialog item={view} returnTo={returnTo} />
            </>
          ))}
          {status === "approved" && canManage && <ExecuteDialog item={view} returnTo={returnTo} today={today} />}
          {status === "done" && <span className="pill pill-success"><Lock size={12} aria-hidden="true" />Traitement clôturé</span>}
          {status === "refused" && <span className="pill pill-danger">Décision refusée · aucune sortie de fonds</span>}
        </div>
      </footer>

      <details className="fin-history">
        <summary><Clock size={15} aria-hidden="true" />Historique et décisions ({events.length})</summary>
        <ol className="event-list">
          {events.map((event) => (
            <li key={event.id}><strong>{event.action}</strong><small>{dayTime(event.created_at)} · {event.actor_name ?? "—"}</small>{event.note && <p>{event.note}</p>}</li>
          ))}
        </ol>
      </details>
    </>
  );
}
