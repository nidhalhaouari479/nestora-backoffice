import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, AlertTriangle, BadgeCheck, Check, CircleCheck, Clock, FileText, Info, Search, Upload } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { BOOKING_STATUS, LOCKED_BOOKING, PAYMENT_PURPOSE, RECIPIENT, day, dayTime, normalize, tnd } from "@/lib/finance-shared";
import { fileName, signProofs, studentNames } from "@/lib/finance";
import { Pill } from "@/components/landlord/Records";
import { Flash } from "@/components/admin/Flash";
import { Select } from "@/components/admin/Select";
import { AnomalyDialog, AttachProofDialog, ProofViewer, ReconciliationDialog, VerifyDialog, type BookingPaymentView } from "./BookingDialogs";
import { todayInTunis } from "@/lib/calendar";
import { validateReservationAction } from "./actions";

export const metadata: Metadata = { title: "Paiements de réservation" };

type Row = {
  id: string; reference: string; kind: string | null; review_status: string | null; purpose: string | null; amount_tnd: number; expected_tnd: number | null;
  due_date: string | null; recipient: string | null; claimed_reference: string | null; proof_path: string | null; proof_uploaded_at: string | null;
  verified_amount_tnd: number | null; bank_reference: string | null; transaction_date: string | null; method: string | null; verification_source: string | null;
  verifier_name: string | null; reconciled_at: string | null; issue_note: string | null; student_id: string | null; payer_name: string | null; submitted_at: string;
  listings: { title: string; neighborhood: string | null } | null;
  rental_cases: { id: string; reference: string; student_name: string; hold_id: string | null; status: string } | null;
};

const FILTERS = [["all", "Tous les états"], ["pending", "À vérifier"], ["mismatch", "Écarts"], ["failed", "Échoué"], ["verified", "Confirmés"], ["missing", "Sans preuve"]] as const;
const ANOMALIES = ["mismatch", "duplicate", "issue"];

// Rapprocher chaque justificatif avec une transaction réellement reçue avant de confirmer le paiement.
export default async function BookingPaymentsPage({ searchParams }: PageProps<"/booking-payments">) {
  const staff = await requireStaff("booking-payments");
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q.trim() : "";
  const filter = typeof query.f === "string" && FILTERS.some(([key]) => key === query.f) ? query.f : "all";
  const canManage = staff.permissions.includes("payments.approve");

  const { data, error } = await getSupabaseAdmin().from("payments")
    .select("id, reference, kind, review_status, purpose, amount_tnd, expected_tnd, due_date, recipient, claimed_reference, proof_path, proof_uploaded_at, verified_amount_tnd, bank_reference, transaction_date, method, verification_source, verifier_name, reconciled_at, issue_note, student_id, payer_name, submitted_at, listings(title, neighborhood), rental_cases(id, reference, student_name, hold_id, status)")
    .order("submitted_at", { ascending: false }).limit(500);
  const rows = (data ?? []) as unknown as Row[];
  const names = await studentNames(rows.map((row) => row.student_id));

  const payments = rows.map((row) => {
    const status = row.review_status ?? "pending";
    const booking = row.rental_cases?.reference ?? "—";
    const student = (row.student_id && names.get(row.student_id)?.name) || row.rental_cases?.student_name || row.payer_name || "Étudiant";
    const house = row.listings ? `${row.listings.title}${row.listings.neighborhood ? ` · ${row.listings.neighborhood}` : ""}` : "Maison";
    return {
      row, status, booking, student, house,
      purpose: row.purpose ?? PAYMENT_PURPOSE[row.kind ?? "initial"] ?? "Paiement",
      path: row.rental_cases?.hold_id || row.kind === "initial" ? "Instant Booking" : "Réservation",
      expected: Number(row.expected_tnd ?? row.amount_tnd),
    };
  });

  const term = normalize(q);
  const visible = payments.filter((item) => (filter === "all" || (filter === "mismatch" ? ANOMALIES.includes(item.status) : item.status === filter))
    && (!term || normalize(`${item.student} ${item.booking} ${item.row.reference} ${item.house} ${item.row.claimed_reference ?? ""}`).includes(term)));
  const selected = payments.find((item) => item.row.id === query.id) ?? visible[0] ?? null;
  const count = (test: (status: string) => boolean) => payments.filter((item) => test(item.status)).length;
  const listQuery = new URLSearchParams({ ...(q ? { q } : {}), ...(filter !== "all" ? { f: filter } : {}) });
  const link = (id: string) => `/booking-payments?${new URLSearchParams({ ...Object.fromEntries(listQuery), id }).toString()}`;
  const returnTo = `/booking-payments?${listQuery.toString()}`;

  const kpis = [
    { tone: "yellow", icon: Clock, label: "Preuves à vérifier", value: count((s) => s === "pending"), hint: "Justificatifs non rapprochés" },
    { tone: "pink", icon: AlertTriangle, label: "Anomalies", value: count((s) => ANOMALIES.includes(s)), hint: "Montants ou références à contrôler" },
    { tone: "green", icon: Check, label: "Paiements confirmés", value: count((s) => s === "verified"), hint: "Réception vérifiée indépendamment" },
    { tone: "blue", icon: FileText, label: "Sans justificatif", value: count((s) => s === "missing"), hint: "Échéances sans preuve transmise" },
  ];

  let view: BookingPaymentView | null = null;
  if (selected) {
    const proofs = await signProofs([selected.row.proof_path]);
    const r = selected.row;
    view = {
      id: r.id, reference: r.reference, obligation: r.reference, booking: selected.booking, student: selected.student, expected: selected.expected,
      claimed: r.proof_path ? Number(r.amount_tnd) : null, claimedRef: r.claimed_reference, recipient: r.recipient ?? "nestora", issue: r.issue_note,
      proofName: fileName(r.proof_path), proofUrl: r.proof_path ? proofs.get(r.proof_path) ?? null : null, proofIsPdf: Boolean(r.proof_path?.endsWith(".pdf")),
      verifiedAmount: r.verified_amount_tnd === null ? null : Number(r.verified_amount_tnd), bankRef: r.bank_reference, transactionDate: r.transaction_date,
      method: r.method, source: r.verification_source, verifier: r.verifier_name, verifiedAt: r.reconciled_at ? dayTime(r.reconciled_at) : null,
    };
  }
  const locked = selected ? LOCKED_BOOKING.includes(selected.status) : true;

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h2>Paiements de réservation</h2>
          <p>Rapprocher chaque justificatif avec une transaction réellement reçue avant de confirmer le paiement d&apos;une réservation.</p>
        </div>
        {canManage && view && (
          <AttachProofDialog payment={view} returnTo={returnTo} disabled={locked} buttonClass="button-dark"
            label={<><Upload size={16} aria-hidden="true" />Ajouter une preuve</>} />
        )}
      </div>
      <Flash saved={query.saved} />
      {typeof query.error === "string" && <p className="notice notice-error flash" role="alert"><AlertCircle size={16} aria-hidden="true" />{query.error}</p>}
      {error && <p className="notice notice-error flash" role="alert">Paiements indisponibles : applique la migration 202611240002_finance_operations.sql.</p>}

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
            <div><h3>Paiements de réservation</h3><p>Demandes reliées aux échéances existantes.</p></div>
            <span className="count-chip">{visible.length} dossiers</span>
          </header>
          <form className="fin-filters" role="search">
            <label className="filter-search">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">Rechercher</span>
              <input name="q" defaultValue={q} placeholder="Étudiant, dossier, référence" />
            </label>
            <Select name="f" defaultValue={filter} aria-label="État" autoSubmit>
              {FILTERS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </Select>
          </form>
          {visible.length === 0 ? (
            <div className="panel-empty"><strong>Aucun paiement trouvé</strong><p>Modifiez la recherche ou le filtre.</p></div>
          ) : (
            <ul className="fin-items">
              {visible.map((item) => (
                <li key={item.row.id}>
                  <Link href={link(item.row.id)} className="fin-item" aria-current={selected?.row.id === item.row.id ? "true" : undefined} scroll={false}>
                    <span className="fin-item-top"><small className="mono">{item.row.reference} · {item.booking}</small><Pill status={BOOKING_STATUS[item.status]} /></span>
                    <strong>{item.student}</strong>
                    <span className="fin-item-sub">{item.purpose} · {item.path} · {item.house}</span>
                    <span className="fin-item-foot"><small>Échéance {day(item.row.due_date)}</small><b>{tnd(item.expected)}</b></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="panel fin-detail" aria-label="Contrôle du paiement">
          <header className="panel-header">
            <div><h3>Contrôle du paiement</h3><p>Justificatif, montant attendu et rapprochement réel.</p></div>
            <span className="count-chip">TND</span>
          </header>
          {!selected || !view ? <p className="panel-empty">Sélectionnez un paiement dans la liste.</p> : (
            <>
              <div className="fin-hero">
                <div className="fin-hero-top">
                  <div>
                    <small className="fin-eyebrow">{selected.booking} · {selected.row.reference}</small>
                    <h3>{selected.student}</h3>
                    <p>{selected.house}</p>
                  </div>
                  <Pill status={BOOKING_STATUS[selected.status]} />
                </div>
                <dl className="fin-tiles">
                  <div><dt>Nature</dt><dd>{selected.purpose}</dd></div>
                  <div><dt>Échéance</dt><dd>{day(selected.row.due_date)}</dd></div>
                  <div><dt>Destinataire</dt><dd>{RECIPIENT[view.recipient] ?? view.recipient}</dd></div>
                  <div><dt>Référence</dt><dd>{selected.row.reference}</dd></div>
                </dl>
              </div>

              <div className="fin-section">
                <div className="fin-section-head">
                  <div><h4>Justificatif transmis</h4><p>Document associé à l&apos;échéance du dossier.</p></div>
                  {canManage && !locked && view.proofName && <AttachProofDialog payment={view} returnTo={returnTo} label={<><Upload size={15} aria-hidden="true" />Remplacer</>} />}
                </div>
                {view.proofName ? (
                  <div className="fin-file">
                    <span className="doc-icon"><FileText size={18} aria-hidden="true" /></span>
                    <div>
                      <strong>{view.proofName}</strong>
                      <small>Transmis le {dayTime(selected.row.proof_uploaded_at)} · Déclaration {tnd(view.claimed)}</small>
                      <span className={`fin-tag ${locked ? "tag-ok" : "tag-wait"}`}>{locked ? "Paiement rapproché" : "Justificatif non probant seul"}</span>
                    </div>
                    <ProofViewer payment={view} />
                  </div>
                ) : (
                  <div className="fin-file is-empty">
                    <span className="doc-icon"><FileText size={18} aria-hidden="true" /></span>
                    <div><strong>Aucun justificatif transmis</strong><small>Une échéance existe, mais aucune preuve de paiement n&apos;est liée.</small></div>
                    {canManage && !locked && <AttachProofDialog payment={view} returnTo={returnTo} label={<><Upload size={15} aria-hidden="true" />Ajouter</>} />}
                  </div>
                )}
              </div>

              <div className="fin-section">
                <div className="fin-section-head">
                  <div><h4>Rapprochement</h4><p>{view.recipient === "landlord" ? "Paiement versé directement au propriétaire, non encaissé par AlmaDwell." : "Encaissement à constater sur le compte AlmaDwell."}</p></div>
                </div>
                <div className="fin-amounts">
                  <div><small>Montant attendu</small><strong>{tnd(view.expected)}</strong><span>Échéance enregistrée</span></div>
                  <div className={view.claimed === null ? "is-muted" : ""}><small>Montant déclaré</small><strong>{view.claimed === null ? "Non déclaré" : tnd(view.claimed)}</strong><span>Déclaration ou justificatif</span></div>
                  <div className={view.verifiedAmount === null ? "is-muted" : ""}><small>Montant vérifié</small><strong>{view.verifiedAmount === null ? "Non confirmé" : tnd(view.verifiedAmount)}</strong><span>Source bancaire / prestataire</span></div>
                </div>
                <ResultBand status={selected.status} issue={view.issue} />
                {locked && selected.status === "verified" && (
                  <dl className="fin-strip">
                    {view.bankRef && <div><dt>Référence bancaire / PSP</dt><dd>{view.bankRef}</dd></div>}
                    <div><dt>Méthode · Date de transaction</dt><dd>{view.method ?? "—"} · {day(view.transactionDate)}</dd></div>
                    <div><dt>Validé par · Date</dt><dd>{view.verifier ?? "—"} · {view.verifiedAt ?? "—"}</dd></div>
                  </dl>
                )}
              </div>

              <footer className="fin-footer">
                {locked ? (
                  <>
                    <p>Confirmation verrouillée · Correction via procédure financière</p>
                    {selected.status === "verified" && <ReconciliationDialog payment={view} />}
                    {selected.status === "verified" && canManage && selected.row.rental_cases && ["open", "payment_review"].includes(selected.row.rental_cases.status) && (
                      <form action={validateReservationAction}>
                        <input type="hidden" name="id" value={selected.row.id} />
                        <input type="hidden" name="case_id" value={selected.row.rental_cases.id} />
                        <input type="hidden" name="return_to" value={returnTo} />
                        <button type="submit" className="button-dark"><BadgeCheck size={16} aria-hidden="true" />Valider la réservation transmise</button>
                      </form>
                    )}
                    {selected.status === "verified" && selected.row.rental_cases && !["open", "payment_review", "cancelled"].includes(selected.row.rental_cases.status) && (
                      <span className="fin-tag tag-ok">Réservation validée</span>
                    )}
                  </>
                ) : (
                  <>
                    <p>Une preuve reçue ne suffit jamais à confirmer un paiement.</p>
                    {canManage && (
                      <div className="fin-footer-actions">
                        <AnomalyDialog payment={view} returnTo={returnTo} />
                        <VerifyDialog payment={view} returnTo={returnTo} operator={staff.fullName} today={todayInTunis()} />
                      </div>
                    )}
                  </>
                )}
              </footer>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function ResultBand({ status, issue }: { status: string; issue: string | null }) {
  if (status === "verified") return <p className="fin-band band-ok"><CircleCheck size={16} aria-hidden="true" /><span><b>Transaction rapprochée.</b> Le paiement a été confirmé à partir d&apos;une source indépendante.</span></p>;
  if (ANOMALIES.includes(status)) return <p className="fin-band band-bad"><AlertTriangle size={16} aria-hidden="true" /><span><b>Vérification nécessaire.</b> {issue || "Une anomalie doit être examinée avant toute confirmation."}</span></p>;
  if (status === "failed") return <p className="fin-band band-bad"><span>Paiement échoué · {issue || "Nouvelle tentative requise."}</span></p>;
  if (status === "missing") return <p className="fin-band band-wait"><Info size={16} aria-hidden="true" /><span>Aucun justificatif transmis. Une transaction réellement constatée sur le relevé peut néanmoins être vérifiée par un opérateur autorisé.</span></p>;
  return <p className="fin-band band-wait"><Clock size={16} aria-hidden="true" /><span><b>Preuve reçue, argent non confirmé.</b> Vérifiez le mouvement sur le relevé bancaire ou chez le prestataire avant de valider.</span></p>;
}
