import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, ArrowRight, Calendar, Check, ChevronRight, Clock, Info, Lock, Search, X } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { loadHolds, type HoldItem, type HoldState } from "@/lib/holds";
import { normalize, tnd } from "@/lib/finance-shared";
import { Pill } from "@/components/landlord/Records";
import { Flash } from "@/components/admin/Flash";
import { Select } from "@/components/admin/Select";
import { CancelHoldDialog, Countdown, HoldTimer } from "./HoldClient";

export const metadata: Metadata = { title: "Hold 24h" };

const STATE: Record<HoldState, { label: string; tone: string }> = {
  active: { label: "Active", tone: "success" },
  urgent: { label: "Active", tone: "warning" },
  expired: { label: "Expirée", tone: "danger" },
  converted: { label: "Convertie", tone: "info" },
  cancelled: { label: "Annulée", tone: "neutral" },
};

const FILTERS = [["all", "Tous les statuts"], ["active", "Actives"], ["urgent", "Échéance sous 2 h"], ["converted", "Converties"], ["expired", "Expirées"], ["cancelled", "Annulées"]] as const;

const CLOSED_LABEL: Record<string, string> = { expired: "Délai écoulé", converted: "Option convertie", cancelled: "Option annulée" };

const CANCEL_REASON: Record<string, string> = {
  released: "Annulée par l’étudiant depuis l’application.",
  listing_rented: "Logement loué par un autre étudiant : option fermée sans pénalité.",
  admin_cancelled: "Annulée par l’administration.",
};

const stamp = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const short = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const at = (iso: string | null) => (iso ? stamp.format(new Date(iso)) : "—");

function isLive(item: HoldItem) {
  return item.state === "active" || item.state === "urgent";
}

// Suivre les échéances et les choix des étudiants avant la réservation.
export default async function HoldsPage({ searchParams }: PageProps<"/holds">) {
  const staff = await requireStaff("holds");
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q.trim() : "";
  const filter = typeof query.f === "string" && FILTERS.some(([key]) => key === query.f) ? query.f : "all";
  const { holds, error } = await loadHolds();
  const listQuery = new URLSearchParams({ ...(q ? { q } : {}), ...(filter !== "all" ? { f: filter } : {}) }).toString();
  const backHref = `/holds${listQuery ? `?${listQuery}` : ""}`;

  const selected = typeof query.id === "string" ? holds.find((item) => item.id === query.id) : undefined;
  if (selected) {
    return <HoldDetail item={selected} backHref={backHref} saved={query.saved} canManage={staff.permissions.includes("holds.manage")} />;
  }

  const term = normalize(q);
  const rows = holds.filter((item) => (filter === "all" || (filter === "active" ? isLive(item) : item.state === filter))
    && (!term || normalize(`${item.code} ${item.studentName} ${item.studentPhone ?? ""} ${item.listingTitle} ${item.neighborhood ?? ""}`).includes(term)));
  const count = (test: (item: HoldItem) => boolean) => holds.filter(test).length;
  const kpis = [
    { tone: "green", icon: Clock, label: "Options actives", value: count(isLive), hint: "En cours de validité" },
    { tone: "yellow", icon: AlertTriangle, label: "Échéance dans les 2 h", value: count((item) => item.state === "urgent"), hint: "Suivi prioritaire" },
    { tone: "blue", icon: ArrowRight, label: "Converties", value: count((item) => item.state === "converted"), hint: "Vers un autre parcours" },
    { tone: "pink", icon: X, label: "Expirées / annulées", value: count((item) => item.state === "expired" || item.state === "cancelled"), hint: "Non convertibles" },
  ];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h2>Hold 24h</h2>
          <p>Suivre les échéances et les choix des étudiants avant la réservation.</p>
        </div>
      </div>
      <Flash saved={query.saved} />
      {error && <p className="notice notice-error flash" role="alert">Options indisponibles : vérifie la migration 202610170003_holds_engagement.sql.</p>}

      <ul className="kpi-grid kpi-4">
        {kpis.map((kpi) => (
          <li key={kpi.label} className={`kpi kpi-${kpi.tone}`}>
            <span className="kpi-icon"><kpi.icon size={18} aria-hidden="true" /></span>
            <p>{kpi.label}</p><strong>{kpi.value}</strong><small>{kpi.hint}</small>
          </li>
        ))}
      </ul>

      <section className="panel table-panel">
        <header className="panel-header table-panel-header">
          <div><h3>Toutes les options</h3><p>Une ligne par option : la maison bloquée et l’étudiant qui la tient.</p></div>
          <span className="count-chip">{rows.length} résultat{rows.length > 1 ? "s" : ""}</span>
        </header>
        <form className="table-filters" role="search">
          <label className="filter-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Rechercher une option</span>
            <input name="q" defaultValue={q} placeholder="Rechercher : étudiant, maison, référence..." />
          </label>
          <Select name="f" defaultValue={filter} aria-label="Filtrer par statut" autoSubmit>
            {FILTERS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select>
          <Link href="/holds" className="button-ghost"><X size={15} aria-hidden="true" />Effacer</Link>
        </form>
        {rows.length === 0 ? <p className="panel-empty">Aucune option ne correspond aux filtres.</p> : (
          <div className="table-scroll">
            <table className="data-table fin-table">
              <thead><tr><th>Option</th><th>Étudiant</th><th>Maison</th><th>Statut</th><th>Échéance</th><th>Temps restant</th><th><span className="sr-only">Action</span></th></tr></thead>
              <tbody>
                {rows.map((item) => (
                  <tr key={item.id}>
                    <td><Link href={`/holds?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(listQuery)), id: item.id }).toString()}`} className="row-link"><strong className="mono">{item.code}</strong></Link><small>{short.format(new Date(item.createdAt))}</small></td>
                    <td><strong>{item.studentName}</strong><small>{item.studentPhone ?? "—"}</small></td>
                    <td><strong>{item.listingTitle}</strong><small>{item.neighborhood ?? "—"}{item.price ? ` · ${tnd(item.price)} / mois` : ""}</small></td>
                    <td><Pill status={STATE[item.state]} /></td>
                    <td className="nowrap">{short.format(new Date(item.expiresAt))}</td>
                    <td className="nowrap"><Countdown expiresAt={item.expiresAt} closedLabel={isLive(item) ? undefined : CLOSED_LABEL[item.state]} /></td>
                    <td className="table-actions"><span className="hold-open">Ouvrir<ChevronRight size={15} aria-hidden="true" /></span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="page-footnote">Les échéances sont calculées par le serveur : une option expire même si personne n’a la page ouverte.</p>
    </div>
  );
}

function HoldDetail({ item, backHref, saved, canManage }: { item: HoldItem; backHref: string; saved?: string | string[]; canManage: boolean }) {
  const live = isLive(item);
  const title = { active: "Option en cours", urgent: "Option en cours", converted: "Option convertie", expired: "Option expirée", cancelled: "Option annulée" }[item.state];
  const sub = {
    active: "L’étudiant peut annuler ou poursuivre son parcours jusqu’à l’échéance.",
    urgent: "Échéance proche : l’étudiant doit confirmer ou libérer son option.",
    converted: "Le choix a été enregistré et transmis au dossier suivant.",
    expired: "Le délai de 24 heures est terminé. Aucune conversion n’est autorisée.",
    cancelled: "L’étudiant ou l’administration a mis fin à cette option.",
  }[item.state];
  const step = live ? 1 : item.state === "converted" ? 4 : 3;
  const steps = ["Activation", "Option 24 h", "Issue enregistrée", "Parcours suivant"];
  const history = [
    { title: "Option 24 h activée", by: "Étudiant · Application", at: item.createdAt, note: "Début officiel du délai de 24 heures.", tone: "ok" },
    ...(item.state === "converted" ? [{ title: "Conversion vers réservation immédiate", by: "Étudiant · Application", at: item.closedAt, note: item.caseReference ? `Dossier de réservation ${item.caseReference} créé · paiement en attente de vérification.` : "Dossier de réservation créé.", tone: "ok" }] : []),
    ...(item.state === "expired" ? [{ title: "Option expirée automatiquement", by: "Système · Expiration", at: item.closedAt ?? item.expiresAt, note: "Après 24 h, aucune conversion n’est autorisée.", tone: "warn" }] : []),
    ...(item.state === "cancelled" ? [{ title: "Option annulée", by: item.closedReason === "admin_cancelled" ? `Administration · ${item.closedBy ?? "Backoffice"}` : item.closedReason === "listing_rented" ? "Système · Logement loué" : "Étudiant · Application", at: item.closedAt, note: item.closedNote ? `Motif : ${item.closedNote}` : CANCEL_REASON[item.closedReason ?? ""] ?? "", tone: "warn" }] : []),
  ].reverse();

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h2>Détail de l’option 24 h</h2>
          <p>Une échéance unique, des actions contrôlées et un historique traçable.</p>
        </div>
        <div className="page-actions"><Link href={backHref} className="button-outline"><ArrowLeft size={15} aria-hidden="true" />Toutes les options</Link></div>
      </div>
      <Flash saved={saved} />

      <section className="panel hold-head">
        <div className="hold-head-top">
          <span className="hold-head-icon"><Clock size={20} aria-hidden="true" /></span>
          <div>
            <h3>{item.code} · {item.studentName}</h3>
            <p>{item.listingTitle}{item.neighborhood ? ` · ${item.neighborhood}` : ""}</p>
          </div>
          <div className="hold-head-pills"><Pill status={STATE[item.state]} /><span className="pill pill-info">Option 24 heures</span></div>
        </div>
        <dl className="hold-facts">
          <div><dt>Étudiant</dt><dd>{item.studentId ? <Link href={`/students/${item.studentId}`} className="text-link">{item.studentName}</Link> : item.studentName}</dd></div>
          <div><dt>Téléphone</dt><dd>{item.studentPhone ?? "—"}</dd></div>
          <div><dt>Activée le</dt><dd>{at(item.createdAt)}</dd></div>
          <div><dt>Expire le</dt><dd>{at(item.expiresAt)}</dd></div>
        </dl>
      </section>

      <div className="hold-grid">
        <div className="panel-stack">
          <section className={`hold-track ${live ? "" : "is-closed"}`}>
            <small className="hold-eyebrow"><Clock size={13} aria-hidden="true" />Suivi de l’option</small>
            <h3>{title}</h3>
            <p>{sub}</p>
            {live ? <HoldTimer expiresAt={item.expiresAt} /> : <div className="hold-closed"><small>Délai de conversion</small><strong>{CLOSED_LABEL[item.state]}</strong></div>}
            <dl>
              <div><dt>Début de l’option</dt><dd>{at(item.createdAt)}</dd></div>
              <div><dt>Échéance ferme</dt><dd>{at(item.expiresAt)}</dd></div>
            </dl>
          </section>

          <section className="panel">
            <header className="panel-header">
              <div><h3>Cycle de vie de l’option</h3><p>De l’activation à une seule issue finale.</p></div>
              <Pill status={live ? { label: "En cours", tone: "success" } : STATE[item.state]} />
            </header>
            <ol className="hold-steps">
              {steps.map((label, index) => {
                const done = index < step;
                const current = index === step && live;
                return <li key={label} className={done ? "done" : current ? "current" : ""}><span>{done ? <Check size={12} aria-hidden="true" /> : index + 1}</span>{label}</li>;
              })}
            </ol>
            <dl className="fin-grid-list">
              <div><dt>Étudiant</dt><dd>{item.studentName}</dd></div>
              <div><dt>Maison</dt><dd>{item.listingTitle}</dd></div>
              <div><dt>Référence option</dt><dd>{item.code}</dd></div>
              <div><dt>Loyer affiché</dt><dd>{item.price ? `${tnd(item.price)} / mois` : "—"}</dd></div>
              <div><dt>Quartier</dt><dd>{item.neighborhood ?? "—"}</dd></div>
              <div><dt>Parcours suivant</dt><dd>{item.caseReference ? <Link href="/booking-payments" className="text-link">Réservation · {item.caseReference}</Link> : item.state === "converted" ? "Réservation immédiate" : "Non sélectionné"}</dd></div>
            </dl>
          </section>

          <section className="panel">
            <header className="panel-header">
              <div><h3>Historique des événements</h3><p>Source, auteur et date pour chaque changement.</p></div>
              <span className="count-chip">{history.length} événement{history.length > 1 ? "s" : ""}</span>
            </header>
            <ol className="event-list">
              {history.map((event) => (
                <li key={event.title}><strong>{event.title}</strong><small>{event.by} · {at(event.at)}</small>{event.note && <p className="detail-note">{event.note}</p>}</li>
              ))}
            </ol>
          </section>
        </div>

        <div className="panel-stack">
          <section className="panel">
            <header className="panel-header">
              <div><h3>État et prochaines actions</h3><p>Seules les actions encore autorisées sont disponibles.</p></div>
              <Pill status={STATE[item.state]} />
            </header>
            <div className={`hold-state ${live ? "" : "is-closed"}`}>
              <small>{live ? "Option active" : item.state === "converted" ? "Option convertie" : item.state === "expired" ? "Délai dépassé" : "Option annulée"}</small>
              <strong>{live ? (item.state === "urgent" ? "Échéance proche" : "Choix étudiant en attente") : item.state === "converted" ? "Parcours suivant engagé" : "Aucune conversion possible"}</strong>
              <p>{live ? "L’étudiant dispose du délai restant pour annuler l’option ou choisir son parcours suivant (Instant Booking ou visite) depuis l’application." : "Le statut est définitif pour cette option. Un nouveau parcours nécessite une nouvelle demande."}</p>
            </div>
            {live && canManage && <CancelHoldDialog id={item.id} code={item.code} returnTo={backHref} />}
            {item.caseId && <Link href="/booking-payments" className="button-outline full-width hold-link"><ArrowRight size={15} aria-hidden="true" />Voir le paiement de réservation</Link>}
            <p className="fin-help"><b>Les choix de conversion appartiennent à l’application étudiante.</b> L’annulation administrative requiert un motif et ne pénalise pas l’étudiant.</p>
          </section>

          <section className="panel">
            <header className="panel-header"><div><h3>Règles opérationnelles</h3><p>Comportements attendus pour cette fonctionnalité.</p></div></header>
            <ul className="hold-rules">
              <li><Clock size={16} aria-hidden="true" /><div><strong>24 heures strictes</strong><small>Début et expiration enregistrés côté serveur ; l’affichage ne décide pas de la validité.</small></div></li>
              <li><Lock size={16} aria-hidden="true" /><div><strong>Aucune conversion après expiration</strong><small>Le serveur refuse toute action tardive, même avec une page déjà ouverte.</small></div></li>
              <li><ArrowRight size={16} aria-hidden="true" /><div><strong>Une seule issue finale</strong><small>Conversion, annulation ou expiration : une option ne mène qu’à un seul parcours.</small></div></li>
              <li><Calendar size={16} aria-hidden="true" /><div><strong>Expiration sans navigateur ouvert</strong><small>Les options expirées sont fermées à chaque lecture, sans dépendre d’un utilisateur connecté.</small></div></li>
              <li><Info size={16} aria-hidden="true" /><div><strong>Expiration sans décision</strong><small>L’étudiant voit ses nouvelles options suspendues 48 h ; une annulation par l’administration est sans pénalité.</small></div></li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
