import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CalendarDays, Check, ChevronRight, CreditCard, FileText, Home, Search, Wallet } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { todayInTunis } from "@/lib/calendar";
import { RENT_STATUS, STUDENT_DELAY_STATUS, STUDENT_SUBMISSION_STATUS, day2, dayTime, initials, monthName, normalize, shiftMonth, tnd, type RentStatus } from "@/lib/finance-shared";
import { effectiveDue, lineCode, loadMonthLines, loadStudentRentActivity, monthChoices, type MonthLine, type StudentDelay, type StudentSubmission } from "@/lib/finance-rents";
import { signProofs } from "@/lib/finance";
import { Pill } from "@/components/landlord/Records";
import { Flash } from "@/components/admin/Flash";
import { Select } from "@/components/admin/Select";
import { MonthNav } from "@/components/admin/MonthNav";
import {
  CollectorDeclarationDialog, DelayDecisionDialog, GenerateMonthDialog, OpenNextMonthDialog, RecordRentDialog, ReminderDialog,
  StudentCorrectionDialog, ValidateStudentPaymentDialog, VerifyDeclarationDialog, type GenerateItem,
} from "./RentDialogs";

export const metadata: Metadata = { title: "Loyers mensuels" };

const MODE_FILTER = [["all", "Tous les modes"], ["delegated", "Mandat AlmaDwell"], ["direct", "Propriétaire direct"]] as const;
const STATUS_FILTER = [["all", "Tous les statuts"], ["due", "À payer"], ["partial", "Partiel"], ["overdue", "En retard"], ["paid", "Payé confirmé"], ["reported", "Déclaré payé"]] as const;

function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

// Suivi des échéances par contrat étudiant, encaissements et retards, selon le mode de gestion du propriétaire.
export default async function RentsPage({ searchParams }: PageProps<"/rents">) {
  const staff = await requireStaff("rents");
  const query = await searchParams;
  const today = todayInTunis();
  const month = typeof query.m === "string" && /^\d{4}-\d{2}$/.test(query.m) ? query.m : today.slice(0, 7);
  const q = typeof query.q === "string" ? query.q.trim() : "";
  const mode = typeof query.mode === "string" && MODE_FILTER.some(([key]) => key === query.mode) ? query.mode : "all";
  const status = typeof query.status === "string" && STATUS_FILTER.some(([key]) => key === query.status) ? query.status : "all";
  const canManage = staff.permissions.includes("landlord_finance.manage");

  const [{ lines, missingTables }, activity] = await Promise.all([loadMonthLines(today), loadStudentRentActivity()]);
  const due = (line: MonthLine) => effectiveDue(line, activity.delays);
  const inMonth = lines.filter((line) => line.month === month);
  const term = normalize(q);
  const visible = inMonth.filter((line) => (mode === "all" || line.mode === mode) && (status === "all" || line.rentStatus === status)
    && (!term || normalize(`${lineCode("LOY", line)} ${line.leaseRef} ${line.student} ${line.landlord} ${line.unit} ${line.payments.map((p) => p.reference).join(" ")}`).includes(term)));
  const selected = visible.find((line) => line.id === query.id) ?? inMonth.find((line) => line.id === query.id) ?? visible[0] ?? null;

  const selectedProofs = await signProofs((selected ? activity.submissions.get(selected.id) ?? [] : []).map((item) => item.proof_path));

  const baseParams = { m: month, ...(q ? { q } : {}), ...(mode !== "all" ? { mode } : {}), ...(status !== "all" ? { status } : {}) };
  const link = (line: MonthLine, extra: Record<string, string> = {}) => `/rents?${new URLSearchParams({ ...baseParams, m: line.month, ...extra, id: line.id }).toString()}`;
  const returnTo = `/rents?${new URLSearchParams(baseParams).toString()}`;
  const months = monthChoices(month, lines, shiftMonth);

  const sum = (rows: MonthLine[], value: (line: MonthLine) => number) => rows.reduce((total, line) => total + value(line), 0);
  const kpis = [
    { tone: "blue", icon: Wallet, label: "Loyers attendus", value: tnd(sum(inMonth, (line) => line.rent)), hint: "Obligations créées pour la période" },
    { tone: "green", icon: Check, label: "Reçus par AlmaDwell", value: tnd(sum(inMonth.filter((line) => line.mode === "delegated"), (line) => line.received)), hint: "Paiements indépendamment vérifiés" },
    { tone: "yellow", icon: CreditCard, label: "Solde restant dû", value: tnd(sum(inMonth, (line) => line.remaining)), hint: "Tous modes de gestion confondus" },
    { tone: "pink", icon: AlertTriangle, label: "Échéances en retard", value: String(inMonth.filter((line) => line.remaining > 0 && due(line) < today).length), hint: "Contrats avec solde après échéance (délais accordés inclus)" },
  ];
  const soon = lines.filter((line) => line.remaining > 0 && due(line) <= addDays(today, 7)).sort((a, b) => due(a).localeCompare(due(b)));

  // Student démarches waiting for the team: proofs to check, cash to collect, delay requests to decide.
  const todo = lines.flatMap((line) => {
    const items: { line: MonthLine; label: string }[] = [];
    const open = activity.submissions.get(line.id)?.find((item) => item.status === "submitted" || item.status === "ready");
    if (open?.status === "submitted") items.push({ line, label: `Justificatif à vérifier · ${tnd(open.amount)}` });
    else if (open?.status === "ready" && line.remaining > 0) items.push({ line, label: open.collector_declared_at ? "Remise déclarée par le collecteur · à valider" : "Espèces prêtes · collecte en attente" });
    if (activity.delays.get(line.id)?.status === "pending") items.push({ line, label: "Délai demandé · à décider" });
    return items;
  });
  const studentTag = (line: MonthLine) => {
    const open = activity.submissions.get(line.id)?.find((item) => item.status === "submitted" || item.status === "ready");
    const delay = activity.delays.get(line.id);
    if (open?.status === "submitted") return "Justificatif à vérifier";
    if (delay?.status === "pending") return "Délai demandé";
    if (open?.status === "ready" && line.remaining > 0) return "Espèces prêtes";
    return null;
  };

  // Preview of "Générer le mois": active leases of the month still without a line.
  const lastDay = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const { data: leaseData } = await getSupabaseAdmin().from("lease_contracts")
    .select("id, reference, student_name, monthly_rent_tnd, collected_by, rent_due_day, start_date, end_date")
    .eq("status", "active").lte("start_date", `${month}-${String(lastDay).padStart(2, "0")}`).gte("end_date", `${month}-01`);
  const leases = (leaseData ?? []) as { id: string; reference: string; student_name: string; monthly_rent_tnd: number; collected_by: string; rent_due_day: number | null; start_date: string; end_date: string }[];
  const covered = new Set(inMonth.map((line) => line.leaseId));
  const toGenerate: GenerateItem[] = leases.filter((lease) => !covered.has(lease.id)).map((lease) => ({
    leaseRef: lease.reference, student: lease.student_name, mode: lease.collected_by === "direct" ? "Propriétaire direct" : "Mandat AlmaDwell",
    due: `${month}-${String(Math.min(lease.rent_due_day ?? 5, lastDay)).padStart(2, "0")}`, rent: Number(lease.monthly_rent_tnd),
  }));

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h2>Loyers mensuels</h2>
          <p>Suivi des échéances par contrat étudiant, encaissements et retards — selon le mode de gestion du propriétaire.</p>
        </div>
        {canManage && <GenerateMonthDialog month={month} monthLabel={monthName(month)} items={toGenerate} existing={leases.length - toGenerate.length} returnTo={returnTo} />}
      </div>
      <Flash saved={query.saved} />
      {missingTables && <p className="notice notice-error flash" role="alert">Loyers indisponibles : applique la migration 202611240002_finance_operations.sql.</p>}
      {!missingTables && activity.missing && <p className="notice notice-info flash">Démarches étudiants (Mon loyer) indisponibles : applique les migrations 202612080040 et 202612080041.</p>}

      <ul className="kpi-grid kpi-4">
        {kpis.map((kpi) => (
          <li key={kpi.label} className={`kpi kpi-${kpi.tone}`}>
            <span className="kpi-icon"><kpi.icon size={18} aria-hidden="true" /></span>
            <p>{kpi.label}</p><strong>{kpi.value}</strong><small>{kpi.hint}</small>
          </li>
        ))}
      </ul>

      <details className="panel fin-soon">
        <summary>Retards et échéances des 7 prochains jours · {soon.length}</summary>
        {soon.length === 0 ? <p className="panel-empty">Aucune échéance en retard ou dans les 7 prochains jours.</p> : (
          <ul>
            {soon.map((line) => (
              <li key={line.id}>
                <Link href={`/rents?${new URLSearchParams({ m: line.month, id: line.id }).toString()}`} className={`fin-soon-item ${due(line) < today ? "is-late" : ""}`}>
                  <b>{due(line) < today ? "En retard" : "À venir"}</b> · {due(line)} · {line.student} · {tnd(line.remaining)}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </details>

      {!activity.missing && (
        <details className="panel fin-soon rent-bo-todo" open={todo.length > 0}>
          <summary>Démarches étudiants à traiter · {todo.length}</summary>
          {todo.length === 0 ? <p className="panel-empty">Aucun justificatif, collecte ou délai en attente.</p> : (
            <ul>
              {todo.map((item, index) => (
                <li key={`${item.line.id}-${index}`}>
                  <Link href={`/rents?${new URLSearchParams({ m: item.line.month, id: item.line.id }).toString()}`} className="fin-soon-item">
                    <b>{item.label}</b> · {monthName(item.line.month)} · {item.line.student} · {item.line.leaseRef}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </details>
      )}

      <div className="fin-split table-first">
        <section className="panel table-panel fin-table-panel">
          <header className="panel-header table-panel-header">
            <div><h3>Relevés de loyers</h3><p>Une ligne par contrat actif et par mois, sans doublon.</p></div>
            <span className="count-chip">{visible.length} relevé{visible.length > 1 ? "s" : ""}</span>
          </header>
          <div className="fin-toolbar">
            <MonthNav month={month} months={months} basePath="/rents" params={{ ...baseParams }} />
            <form className="fin-filters inline" role="search">
              <input type="hidden" name="m" value={month} />
              <label className="filter-search">
                <Search size={16} aria-hidden="true" />
                <span className="sr-only">Rechercher</span>
                <input name="q" defaultValue={q} placeholder="Étudiant, client, contrat ou référence" />
              </label>
              <Select name="mode" defaultValue={mode} aria-label="Mode de gestion" autoSubmit>
                {MODE_FILTER.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </Select>
              <Select name="status" defaultValue={status} aria-label="Filtrer par statut" autoSubmit>
                {STATUS_FILTER.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </Select>
            </form>
          </div>
          {visible.length === 0 ? (
            <p className="panel-empty fin-empty"><CalendarDays size={18} aria-hidden="true" />Aucun relevé pour ces filtres. Utilise « Générer le mois » pour créer les obligations manquantes.</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table fin-table">
                <thead><tr><th>Étudiant / contrat</th><th>Propriétaire / logement</th><th>Échéance</th><th>Montant</th><th>Solde dû</th><th>Statut</th><th><span className="sr-only">Ouvrir</span></th></tr></thead>
                <tbody>
                  {visible.map((line) => (
                    <tr key={line.id} aria-current={selected?.id === line.id ? "true" : undefined}>
                      <td><Link href={link(line)} scroll={false} className="row-link" aria-label={`Ouvrir le relevé ${lineCode("LOY", line)}`}><strong>{line.student}</strong></Link><small className="mono">{line.leaseRef}</small></td>
                      <td><strong>{line.landlord}</strong><small>{line.unit}</small></td>
                      <td className="nowrap">{day2(line.due)}</td>
                      <td className="nowrap"><strong>{tnd(line.rent)}</strong></td>
                      <td className="nowrap"><strong>{tnd(line.remaining)}</strong></td>
                      <td><Pill status={RENT_STATUS[line.rentStatus]} />{studentTag(line) && <small className="rent-bo-tag">{studentTag(line)}</small>}</td>
                      <td className="table-actions"><ChevronRight size={16} aria-hidden="true" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <footer className="fin-table-foot"><span>{inMonth.length} obligation{inMonth.length > 1 ? "s" : ""} générée{inMonth.length > 1 ? "s" : ""} pour {monthName(month).toLowerCase()}</span><span>Montants en TND · période sélectionnée</span></footer>
        </section>

        <RentDetail line={selected} canManage={canManage} today={today} returnTo={selected ? link(selected) : returnTo}
          student={selected && !activity.missing ? {
            submissions: activity.submissions.get(selected.id) ?? [], delay: activity.delays.get(selected.id) ?? null, proofs: selectedProofs,
            hasNext: lines.some((line) => line.leaseId === selected.leaseId && line.month === shiftMonth(selected.month, 1)),
          } : null} />
      </div>
    </div>
  );
}

type StudentSide = { submissions: StudentSubmission[]; delay: StudentDelay | null; proofs: Map<string, string | null>; hasNext: boolean };

function RentDetail({ line, canManage, today, returnTo, student }: { line: MonthLine | null; canManage: boolean; today: string; returnTo: string; student: StudentSide | null }) {
  if (!line) return <section className="panel fin-detail"><p className="panel-empty">Sélectionne un relevé dans la liste.</p></section>;
  const nestora = line.mode === "delegated";
  const code = lineCode("LOY", line);
  const progress = line.rent > 0 ? Math.min(100, Math.max(0, (line.received / line.rent) * 100)) : 0;
  const status: RentStatus = line.rentStatus;
  return (
    <section className="panel fin-detail" aria-label="Détail du loyer">
      <header className="panel-header">
        <div><h3>Détail du loyer</h3><p>{code} · {monthName(line.month)}</p></div>
        <Pill status={RENT_STATUS[status]} />
      </header>
      <div className="fin-hero">
        <div className="fin-hero-top">
          <div><h3>{line.student}</h3><p>{line.unit}</p></div>
          <span className="fin-avatar">{initials(line.student)}</span>
        </div>
        <dl className="fin-tiles two">
          <div><dt>Contrat</dt><dd>{line.leaseRef}</dd></div>
          <div><dt>Échéance</dt><dd>{day2(line.due)}</dd></div>
          <div><dt>Propriétaire</dt><dd>{line.landlord}</dd></div>
          <div><dt>Gestion du paiement</dt><dd>{nestora ? "Mandat AlmaDwell" : "Gestion propriétaire"}</dd></div>
        </dl>
      </div>

      <div className="fin-balance">
        <div className="fin-balance-top"><small>Solde à régler</small><strong>{tnd(line.remaining)}</strong></div>
        <div className="fin-progress" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>
        <p>{nestora ? `${tnd(line.received)} encaissés et vérifiés par AlmaDwell sur ${tnd(line.rent)}` : `${tnd(line.received)} déclarés par le propriétaire sur ${tnd(line.rent)}`}</p>
      </div>
      {!nestora && <p className="notice notice-info">Le loyer est collecté directement par le propriétaire. Les montants déclarés payés ne sont <b>pas des encaissements AlmaDwell</b>.</p>}

      <div className="fin-section">
        <div className="fin-section-head"><h4>Paiements enregistrés</h4><small className="muted">{line.payments.length} opération{line.payments.length === 1 ? "" : "s"}</small></div>
        {line.payments.length === 0 ? <p className="panel-empty">Aucun paiement enregistré pour ce mois.</p> : (
          <ul className="fin-moves">
            {line.payments.map((payment) => (
              <li key={payment.id}>
                <span className={`fin-move-icon ${payment.kind === "verified" ? "is-ok" : ""}`}>{payment.kind === "verified" ? <Check size={15} aria-hidden="true" /> : <Home size={15} aria-hidden="true" />}</span>
                <div>
                  <strong>{payment.kind === "verified" ? "Encaissement vérifié" : "Déclaré par propriétaire"}</strong>
                  <small>{day2(payment.paid_on)} · {payment.reference}</small>
                  <small>{payment.verification_reference ? `Vérifié · ${payment.verification_reference}` : payment.source}</small>
                </div>
                <b>{tnd(payment.amount)}</b>
              </li>
            ))}
          </ul>
        )}
      </div>

      {student && <StudentActivity line={line} student={student} canManage={canManage} returnTo={returnTo} code={code} />}

      {canManage && (
        <div className="fin-actions">
          <RecordRentDialog id={line.id} code={code} student={line.student} month={line.month} leaseRef={line.leaseRef} remaining={line.remaining} nestora={nestora} today={today} returnTo={returnTo} />
          <div className="fin-links">
            <Link href={`/student-contracts?q=${encodeURIComponent(line.leaseRef)}`} className="button-outline"><FileText size={15} aria-hidden="true" />Fiche contrat</Link>
            <Link href={`/landlords/${line.landlordId}/finances`} className="button-outline"><Wallet size={15} aria-hidden="true" />Finances client</Link>
          </div>
          {line.payments.filter((payment) => payment.kind === "reported").map((payment) => (
            <VerifyDeclarationDialog key={payment.id} paymentId={payment.id} reference={payment.reference} returnTo={returnTo} />
          ))}
          {line.remaining > 0 && (
            <ReminderDialog id={line.id} code={code} student={line.student} email={line.studentEmail} month={line.month} remaining={line.remaining} due={line.due} returnTo={returnTo} />
          )}
          {line.reminders.map((date) => <small key={date} className="muted">Relance consignée · {date}</small>)}
        </div>
      )}
    </section>
  );
}

// Démarches de l'étudiant (Mon loyer) on the selected month: proofs, cash collection, collector declaration, delay.
function StudentActivity({ line, student, canManage, returnTo, code }: { line: MonthLine; student: StudentSide; canManage: boolean; returnTo: string; code: string }) {
  const nestora = line.mode === "delegated";
  const open = student.submissions.find((item) => item.status === "submitted" || item.status === "ready") ?? null;
  const delay = student.delay;
  return (
    <div className="fin-section rent-bo-student">
      <div className="fin-section-head"><h4>Démarches de l’étudiant</h4><small className="muted">Mon loyer · {nestora ? "collecte AlmaDwell" : "collecte propriétaire autorisé"}</small></div>
      {student.submissions.length === 0 && !delay && <p className="panel-empty">Aucune démarche de l’étudiant pour ce mois.</p>}

      {delay && (
        <div className="rent-bo-item">
          <div className="rent-bo-item-head">
            <strong>{delay.kind === "request" ? "Demande de délai" : "Retard signalé"}</strong>
            <Pill status={STUDENT_DELAY_STATUS[delay.status]} />
          </div>
          <small>Échéance initiale {day2(delay.original_due_date)}{delay.requested_date ? ` · date demandée ${day2(delay.requested_date)}` : ""} · {dayTime(delay.created_at)}</small>
          <p className="rent-bo-quote">« {delay.reason} »</p>
          {delay.decided_at && <small>Décision · {delay.decided_by_name ?? "Équipe"} · {dayTime(delay.decided_at)}{delay.decision_note ? ` · ${delay.decision_note}` : ""}</small>}
          {canManage && delay.status === "pending" && (
            <div className="rent-bo-actions">
              <DelayDecisionDialog delayId={delay.id} decision="approved" requested={delay.requested_date} original={delay.original_due_date} returnTo={returnTo} />
              <DelayDecisionDialog delayId={delay.id} decision="rejected" requested={delay.requested_date} original={delay.original_due_date} returnTo={returnTo} />
            </div>
          )}
        </div>
      )}

      {student.submissions.map((item) => {
        const proof = item.proof_path ? student.proofs.get(item.proof_path) : undefined;
        return (
          <div key={item.id} className="rent-bo-item">
            <div className="rent-bo-item-head">
              <strong>{item.method === "cash" ? "Espèces" : "Virement bancaire"} · {item.reference}</strong>
              <Pill status={STUDENT_SUBMISSION_STATUS[item.status]} />
            </div>
            {item.amount !== null && <small>{tnd(item.amount)} · payé le {day2(item.paid_on)}{item.payer_name ? ` · payeur ${item.payer_name}` : ""}</small>}
            <small>{item.submitted_at ? `Transmis ${dayTime(item.submitted_at)}` : `Déclaré prêt ${dayTime(item.created_at)}`}</small>
            {proof && <a href={proof} target="_blank" rel="noopener noreferrer" className="rent-bo-link"><FileText size={14} aria-hidden="true" />{item.proof_name ?? "Justificatif"}</a>}
            {item.collector_declared_at && <small className="rent-bo-warn">Remise déclarée par le collecteur (non validante) · {item.collector_declared_by_name} · {dayTime(item.collector_declared_at)}{item.collector_note ? ` · ${item.collector_note}` : ""}</small>}
            {item.correction_note && item.status === "correction" && <small className="rent-bo-warn">Correction demandée : {item.correction_note}</small>}
            {item.reviewed_at && item.status === "validated" && <small>Validé par {item.reviewed_by_name ?? "l’équipe"} · {dayTime(item.reviewed_at)}</small>}
            {canManage && item.status === "submitted" && line.remaining > 0 && (
              <div className="rent-bo-actions">
                <ValidateStudentPaymentDialog submissionId={item.id} reference={item.reference} amount={item.amount ?? 0} paidOn={item.paid_on} method={item.method} nestora={nestora} returnTo={returnTo} />
                <StudentCorrectionDialog submissionId={item.id} reference={item.reference} returnTo={returnTo} />
              </div>
            )}
          </div>
        );
      })}

      {canManage && line.remaining > 0 && !open?.collector_declared_at && (
        <CollectorDeclarationDialog id={line.id} code={code} student={line.student} nestora={nestora} returnTo={returnTo} />
      )}
      {canManage && line.fullyPaid && !student.hasNext && (
        <OpenNextMonthDialog id={line.id} nextLabel={monthName(shiftMonth(line.month, 1))} returnTo={returnTo} />
      )}
    </div>
  );
}
