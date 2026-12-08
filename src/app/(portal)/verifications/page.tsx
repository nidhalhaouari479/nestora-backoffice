import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Clock3, FileText, Phone, Search, XCircle } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { formatDate } from "@/lib/students";
import {
  DOCUMENT_LABELS, KIND_LABELS, NAME_CHANGE_STATUS, STATUS_LABELS, fileLabels, isImage, listNameChanges, listVerifications, signDocuments,
  type VerificationKind, type VerificationStatus,
} from "@/lib/verifications";
import { Flash } from "@/components/admin/Flash";
import { Select } from "@/components/admin/Select";
import { ApproveDialog, CorrectionDialog, NameChangeDialogs, RejectDialog } from "./ReviewDialogs";

export const metadata: Metadata = { title: "Demandes de vérification" };

const TABS: { id: VerificationStatus | "all"; label: string }[] = [
  { id: "pending", label: "À vérifier" },
  { id: "approved", label: "Acceptées" },
  { id: "rejected", label: "Refusées" },
  { id: "all", label: "Toutes" },
];

export default async function VerificationsPage({ searchParams }: PageProps<"/verifications">) {
  await requireStaff("verifications");
  const params = await searchParams;
  const read = (key: string) => (typeof params[key] === "string" ? (params[key] as string).trim() : "");
  const status = TABS.some((tab) => tab.id === read("status")) ? read("status") : "pending";
  const kind = Object.hasOwn(KIND_LABELS, read("kind")) ? (read("kind") as VerificationKind) : "";
  const q = read("q");
  const [{ counts, items, error }, nameChanges] = await Promise.all([
    listVerifications({ status, kind, q }),
    listNameChanges(status === "all" ? "all" : status),
  ]);
  const links = await signDocuments(items.flatMap((item) => item.file_paths));

  const query = (next: Record<string, string>) => {
    const search = new URLSearchParams({ ...(status !== "pending" ? { status } : {}), ...(kind ? { kind } : {}), ...(q ? { q } : {}), ...next });
    for (const [key, value] of [...search.entries()]) if (!value) search.delete(key);
    const text = search.toString();
    return `/verifications${text ? `?${text}` : ""}`;
  };
  const returnTo = query({});

  const kpis = [
    { tone: "yellow", icon: Clock3, label: "À vérifier", value: counts?.pending ?? 0, hint: "Les plus anciennes en premier" },
    { tone: "teal", icon: BadgeCheck, label: "Acceptées", value: counts?.approved ?? 0, hint: "L’étudiant a été prévenu" },
    { tone: "pink", icon: XCircle, label: "Refusées", value: counts?.rejected ?? 0, hint: "Motif envoyé en notification" },
    { tone: "blue", icon: FileText, label: "Documents reçus", value: counts?.all ?? 0, hint: "Identité, faculté et photo" },
  ];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Étudiants</p>
          <h2>Demandes de vérification</h2>
          <p>Identité (carte d’identité ou passeport), justificatif de faculté et photo de profil envoyés par les étudiants. L’identité est obligatoire pour demander une visite ou louer.</p>
        </div>
      </div>

      <Flash saved={params.saved} />
      {error && <p className="notice notice-error flash" role="alert">{error === "forbidden" ? "Accès refusé : permission verifications.manage requise." : "Demandes indisponibles : applique la migration 202611250003_student_verifications.sql."}</p>}
      <p className="notice notice-yellow flash"><Phone size={14} aria-hidden="true" /> Téléphone : service SMS pas encore branché. En mode démo, l’étudiant saisit le code 000000 et son numéro est vérifié directement, sans validation de l’équipe. Le statut du numéro est affiché sur chaque demande.</p>

      <ul className="kpi-grid kpi-4">
        {kpis.map(({ tone, icon: Icon, label, value, hint }) => (
          <li key={label} className={`kpi kpi-${tone}`}>
            <span className="kpi-icon"><Icon size={16} aria-hidden="true" /></span>
            <p>{label}</p>
            <strong>{value}</strong>
            <small>{hint}</small>
          </li>
        ))}
      </ul>

      <nav className="tabs" aria-label="Statut des demandes">
        {TABS.map((tab) => (
          <Link key={tab.id} href={query({ status: tab.id === "pending" ? "" : tab.id })} className="tab" aria-current={status === tab.id ? "page" : undefined}>
            {tab.label}{counts && <span className="tab-count">{counts[tab.id]}</span>}
          </Link>
        ))}
      </nav>

      <section className="panel table-panel">
        <form className="table-filters" role="search">
          {status !== "pending" && <input type="hidden" name="status" value={status} />}
          <label className="filter-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Rechercher</span>
            <input name="q" defaultValue={q} placeholder="Nom, email, téléphone ou n° de document" />
          </label>
          <Select name="kind" defaultValue={kind} aria-label="Type de vérification">
            <option value="">Toutes les vérifications</option>
            {Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
          <button type="submit" className="button-outline">Filtrer</button>
          {(q || kind) && <Link href={query({ q: "", kind: "" })} className="text-link">Effacer</Link>}
        </form>

        {items.length === 0 ? (
          <p className="panel-empty">{status === "pending" && !q && !kind ? "Aucune demande en attente." : "Aucune demande ne correspond à ces filtres."}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr><th>Étudiant</th><th>Vérification</th><th>Document</th><th>Fichiers</th><th>Envoyé le</th><th>Statut</th><th><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const name = item.student.name ?? item.student.email ?? "Étudiant";
                  const summary = `${name} · ${KIND_LABELS[item.kind]} · ${DOCUMENT_LABELS[item.document_type]}${item.document_number ? ` n° ${item.document_number}` : ""}`;
                  const labels = fileLabels(item);
                  return (
                    <tr key={item.id}>
                      <td>
                        {item.student.profile_id ? <Link href={`/students/${item.student.profile_id}`} className="text-link">{name}</Link> : <strong>{name}</strong>}
                        <small>{item.student.email ?? "—"}</small>
                        <small>{item.student.phone ?? "Pas de téléphone"}{item.student.phone ? (item.student.phone_verified ? " · vérifié" : " · non vérifié") : ""}</small>
                      </td>
                      <td>
                        <strong>{KIND_LABELS[item.kind]}</strong>
                        {item.kind === "identity" && <small>Obligatoire pour visiter / louer</small>}
                        {item.previous_rejections > 0 && <small className="verif-warning">{item.previous_rejections} refus précédent{item.previous_rejections > 1 ? "s" : ""}</small>}
                      </td>
                      <td>
                        {DOCUMENT_LABELS[item.document_type]}
                        {item.document_number && <small className="mono">N° {item.document_number}</small>}
                        {item.kind === "faculty" && <small>{item.university_name ?? item.student.university_name ?? "Faculté non renseignée"}</small>}
                      </td>
                      <td>
                        <span className="verif-files">
                          {item.file_paths.map((path, index) => {
                            const url = links.get(path);
                            const label = labels[index] ?? `Fichier ${index + 1}`;
                            if (!url) return <span key={path} className="muted">{label} indisponible</span>;
                            return (
                              <a key={path} href={url} target="_blank" rel="noreferrer" className="verif-file" title={`Ouvrir · ${label}`}>
                                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL from a private bucket */}
                                {isImage(path) ? <img src={url} alt="" /> : <FileText size={18} aria-hidden="true" />}
                                <span>{label}</span>
                              </a>
                            );
                          })}
                        </span>
                      </td>
                      <td className="nowrap">{formatDate(item.submitted_at, true)}</td>
                      <td>
                        <span className={`pill pill-${STATUS_LABELS[item.status].tone}`}>{STATUS_LABELS[item.status].label}</span>
                        {item.reviewed_at && <small>{formatDate(item.reviewed_at, true)}{item.reviewer_name ? ` · ${item.reviewer_name}` : ""}</small>}
                        {item.review_note && <small className={item.status === "rejected" ? "verif-warning" : undefined}>« {item.review_note} »</small>}
                      </td>
                      <td className="table-actions">
                        {item.status === "pending" ? (
                          <span className="contract-actions">
                            <RejectDialog id={item.id} summary={summary} returnTo={returnTo} />
                            <ApproveDialog id={item.id} summary={summary} returnTo={returnTo} />
                          </span>
                        ) : item.status === "approved"
                          ? <CorrectionDialog id={item.id} summary={summary} returnTo={returnTo} />
                          : <span className="muted">Traitée</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {nameChanges && !kind && (
        <section className="panel table-panel">
          <header className="panel-header table-panel-header">
            <div>
              <h3>Modifications du nom <span className="muted">({nameChanges.length})</span></h3>
              <p>Une fois l’identité envoyée, l’étudiant ne peut plus changer son nom lui-même : compare la demande avec la pièce d’identité avant de l’appliquer.</p>
            </div>
          </header>
          {nameChanges.length === 0 ? <p className="panel-empty">Aucune demande de modification du nom.</p> : (
            <div className="table-scroll">
              <table className="data-table">
                <thead><tr><th>Étudiant</th><th>Nom actuel</th><th>Nom demandé</th><th>Pièce d’identité</th><th>Demandée le</th><th>Statut</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {nameChanges.map((item) => {
                    const current = `${item.current_first_name ?? ""} ${item.current_last_name ?? ""}`.trim() || "—";
                    const asked = `${item.first_name} ${item.last_name}`;
                    return (
                      <tr key={item.id}>
                        <td>{item.student.profile_id ? <Link href={`/students/${item.student.profile_id}`} className="text-link">{current}</Link> : current}<small>{item.student.email ?? "—"}</small></td>
                        <td>{current}</td>
                        <td><strong>{asked}</strong></td>
                        <td>{item.identity ? <>{DOCUMENT_LABELS[item.identity.document_type]}{item.identity.document_number && <small className="mono">N° {item.identity.document_number}</small>}<small>{STATUS_LABELS[item.identity.status]?.label ?? item.identity.status}</small></> : <span className="muted">Aucune</span>}</td>
                        <td className="nowrap">{formatDate(item.created_at, true)}</td>
                        <td>
                          <span className={`pill pill-${NAME_CHANGE_STATUS[item.status].tone}`}>{NAME_CHANGE_STATUS[item.status].label}</span>
                          {item.reviewed_at && <small>{formatDate(item.reviewed_at, true)}{item.reviewer_name ? ` · ${item.reviewer_name}` : ""}</small>}
                          {item.review_note && <small className={item.status === "rejected" ? "verif-warning" : undefined}>« {item.review_note} »</small>}
                        </td>
                        <td className="table-actions">
                          {item.status === "pending" ? <NameChangeDialogs id={item.id} summary={`${current} → ${asked}`} returnTo={returnTo} /> : <span className="muted">Traitée</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
