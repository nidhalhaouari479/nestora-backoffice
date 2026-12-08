import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { listingStatus } from "@/lib/catalog";
import {
  CASE_STATUSES, HOLD_STATUSES, PROFILE_FIELD_LABELS, REFERRAL_STATUSES, VISIT_STATUSES, WALLET_KINDS,
  formatDate, formatTnd, genderLabel, getProfileChanges, getStudent, getStudentWallet, studentName, studentPhone,
} from "@/lib/students";
import { DOCUMENT_LABELS, STATUS_LABELS, getStudentAccount, type StudentAccount } from "@/lib/verifications";
import { Flash } from "@/components/admin/Flash";
import { ApproveAllDialog, CorrectionDialog } from "../../verifications/ReviewDialogs";

export const metadata: Metadata = { title: "Fiche étudiant" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Pill({ status }: { status?: { label: string; tone: string } }) {
  return <span className={`pill pill-${status?.tone ?? "neutral"}`}>{status?.label ?? "—"}</span>;
}

function Section({ title, hint, count, empty, children }: { title: string; hint: string; count: number; empty: string; children: ReactNode }) {
  return (
    <section className="panel table-panel">
      <header className="panel-header table-panel-header">
        <div>
          <h3>{title} <span className="muted">({count})</span></h3>
          <p>{hint}</p>
        </div>
      </header>
      {count === 0 ? <p className="panel-empty">{empty}</p> : <div className="table-scroll">{children}</div>}
    </section>
  );
}

function AccountPanel({ account, userId, returnTo }: { account: StudentAccount; userId: string; returnTo: string }) {
  const steps = [
    { label: "Identité", step: account.identity },
    { label: "Faculté", step: account.faculty },
    { label: "Photo de profil", step: account.photo },
  ];
  const waiting = steps.filter((item) => item.step?.status === "pending").length + (account.name_change ? 1 : 0);
  return (
    <section className="panel table-panel">
      <header className="panel-header table-panel-header">
        <div>
          <h3>Vérifications et demandes</h3>
          <p>Dernier document de chaque étape, modifications en attente et préférences de notification de l’étudiant.</p>
        </div>
        {account.can_manage && waiting > 0 && <ApproveAllDialog userId={userId} count={waiting} returnTo={returnTo} />}
      </header>
      <dl className="info-list">
        {steps.map(({ label, step }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {step ? (
                <>
                  <span className={`pill pill-${STATUS_LABELS[step.status]?.tone ?? "neutral"}`}>{STATUS_LABELS[step.status]?.label ?? step.status}</span>{" "}
                  {DOCUMENT_LABELS[step.document_type]}{step.document_number ? ` · n° ${step.document_number}` : ""} · {formatDate(step.submitted_at, true)}
                  {step.review_note && <small>« {step.review_note} »</small>}
                  {account.can_manage && step.status === "approved" && label !== "Photo de profil" && (
                    <> {" "}<CorrectionDialog id={step.id} summary={`${label} · ${DOCUMENT_LABELS[step.document_type]}`} returnTo={returnTo} /></>
                  )}
                </>
              ) : "Aucun document"}
            </dd>
          </div>
        ))}
        <div><dt>Nom demandé</dt><dd>{account.name_change ? <><strong>{account.name_change.first_name} {account.name_change.last_name}</strong> · <Link href="/verifications" className="table-link">à vérifier</Link></> : "—"}</dd></div>
        <div><dt>Nouveau numéro en attente</dt><dd>{account.phone_change ? `${account.phone_change.number} · ${formatDate(account.phone_change.requested_at, true)} (code à confirmer par l’étudiant)` : "—"}</dd></div>
        <div><dt>Notifications</dt><dd>Suivi du logement : {account.preferences.housing_updates ? "oui" : "non"} · Actualités : {account.preferences.news ? "oui" : "non"}</dd></div>
      </dl>
    </section>
  );
}

export default async function StudentPage({ params, searchParams }: PageProps<"/students/[id]">) {
  await requireStaff("students");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const student = await getStudent(id);
  if (!student) notFound();
  const { profile, favorites, visits, holds, cases } = student;
  const [changes, wallet, account] = await Promise.all([getProfileChanges(id), getStudentWallet(id), getStudentAccount(profile.user_id)]);
  const query = await searchParams;
  const display = (field: string, value: string | null) =>
    field === "gender" ? genderLabel(value) : field === "preferred_channel" ? (value === "sms" ? "SMS" : value === "whatsapp" ? "WhatsApp" : value) : value;

  const info: [string, ReactNode][] = [
    ["Prénom", profile.first_name || "—"],
    ["Nom", profile.last_name || "—"],
    ["Email", profile.email ?? "—"],
    ["Email vérifié", <Pill key="email" status={profile.is_email_verified || profile.email_confirmed_at ? { label: `Oui${profile.email_confirmed_at ? ` · ${formatDate(profile.email_confirmed_at)}` : ""}`, tone: "success" } : { label: "Non", tone: "warning" }} />],
    ["Téléphone", studentPhone(profile)],
    ["Téléphone vérifié", <Pill key="phone" status={profile.is_phone_verified ? { label: "Oui", tone: "success" } : { label: "Non", tone: "neutral" }} />],
    ["Genre", genderLabel(profile.gender)],
    ["Faculté", profile.university_name ?? "—"],
    ["Canal préféré", profile.preferred_channel === "whatsapp" ? "WhatsApp" : profile.preferred_channel === "sms" ? "SMS" : profile.preferred_channel],
    ["Inscrit le", formatDate(profile.created_at, true)],
    ["Dernière connexion", formatDate(profile.last_sign_in_at, true)],
    ["Profil modifié le", formatDate(profile.updated_at, true)],
    ["Identifiant compte", <span key="uid" className="mono">{profile.user_id ?? "—"}</span>],
  ];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow"><Link href="/students" className="table-link"><ArrowLeft size={13} aria-hidden="true" />Étudiants</Link></p>
          <h2>{studentName(profile)}</h2>
          <p>{profile.email ?? studentPhone(profile)}</p>
        </div>
      </div>

      <Flash saved={query.saved} />

      <section className="panel table-panel">
        <header className="panel-header table-panel-header">
          <div>
            <h3>Profil</h3>
            <p>Informations saisies à l’inscription sur le site.</p>
          </div>
        </header>
        <dl className="info-list">
          {info.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      </section>

      {account && profile.user_id && <AccountPanel account={account} userId={profile.user_id} returnTo={`/students/${id}`} />}

      <section className="panel table-panel">
        <header className="panel-header table-panel-header">
          <div>
            <h3>Portefeuille</h3>
            <p>Solde, code de parrainage (fixe) et mouvements. Les gains de parrainage sont crédités à la confirmation du paiement de réservation.</p>
          </div>
          {wallet && profile.user_id && <Link href={`/wallets/${profile.user_id}`} className="button-outline button-small">Ouvrir dans Wallet</Link>}
        </header>
        {wallet ? (
          <dl className="info-list">
            <div><dt>Solde</dt><dd><strong>{formatTnd(wallet.balance_tnd)}</strong></dd></div>
            <div><dt>Code de parrainage</dt><dd><span className="mono">{wallet.referral_code}</span></dd></div>
            <div><dt>Montant de départ</dt><dd>{formatTnd(wallet.start_amount_tnd)}</dd></div>
            <div><dt>Portefeuille créé le</dt><dd>{formatDate(wallet.created_at, true)}</dd></div>
          </dl>
        ) : <p className="panel-empty">Portefeuille indisponible : applique la migration 202611250001_wallet_referrals.sql.</p>}
      </section>

      {wallet && (
        <Section title="Parrainages" hint="Locations où l’étudiant a utilisé un code, ou où son code a été utilisé." count={wallet.referrals.length} empty="Aucun parrainage.">
          <table className="data-table">
            <thead><tr><th>Rôle</th><th>Autre étudiant</th><th>Code</th><th>Dossier</th><th>Gain</th><th>Statut</th><th>Date</th></tr></thead>
            <tbody>
              {wallet.referrals.map((item) => (
                <tr key={item.id}>
                  <td>{item.role === "owner" ? "Parrain" : "Filleul"}</td>
                  <td>{item.other_profile_id ? <Link href={`/students/${item.other_profile_id}`} className="table-link">{item.other_name ?? "Étudiant"}</Link> : item.other_name ?? "—"}</td>
                  <td className="mono">{item.code}</td>
                  <td className="mono">{item.case_reference ?? "—"}</td>
                  <td className="nowrap">{formatTnd(item.role === "owner" ? item.owner_reward_tnd : item.user_reward_tnd)}</td>
                  <td><Pill status={REFERRAL_STATUSES[item.status]} /></td>
                  <td className="nowrap">{formatDate(item.rewarded_at ?? item.created_at, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {wallet && (
        <Section title="Mouvements du portefeuille" hint="Chaque crédit avec le solde obtenu." count={wallet.transactions.length} empty="Aucun mouvement.">
          <table className="data-table">
            <thead><tr><th>Date</th><th>Type</th><th>Détail</th><th>Montant</th><th>Solde après</th></tr></thead>
            <tbody>
              {wallet.transactions.map((item) => (
                <tr key={item.id}>
                  <td className="nowrap">{formatDate(item.created_at, true)}</td>
                  <td><strong>{WALLET_KINDS[item.kind] ?? item.kind}</strong></td>
                  <td>{item.label}</td>
                  <td className="nowrap">{Number(item.amount_tnd) > 0 ? "+" : ""}{formatTnd(item.amount_tnd)}</td>
                  <td className="nowrap">{formatTnd(item.balance_after_tnd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      <Section title="Favoris" hint="Maisons enregistrées par l’étudiant." count={favorites.length} empty="Aucun favori.">
        <table className="data-table">
          <thead><tr><th>Maison</th><th>Prix</th><th>Statut</th><th>Ajouté le</th></tr></thead>
          <tbody>
            {favorites.map((item) => (
              <tr key={item.listing_id}>
                <td><Link href={`/properties/${item.listing_id}`} className="table-link">{item.title}</Link><small>{item.neighborhood}</small></td>
                <td className="nowrap">{item.price_tnd} TND</td>
                <td><Pill status={listingStatus(item.status)} /></td>
                <td className="nowrap">{formatDate(item.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Visites" hint="Demandes de visite envoyées depuis le site." count={visits.length} empty="Aucune demande de visite.">
        <table className="data-table">
          <thead><tr><th>Référence</th><th>Maison</th><th>Dates proposées</th><th>Créneau</th><th>Statut</th><th>Demandée le</th></tr></thead>
          <tbody>
            {visits.map((visit) => (
              <tr key={visit.id}>
                <td className="mono">{visit.reference}</td>
                <td><Link href={`/properties/${visit.listing_id}`} className="table-link">{visit.title}</Link></td>
                <td>{visit.confirmed_date ? <strong>{formatDate(visit.confirmed_date)}</strong> : visit.preferred_dates.map((date) => formatDate(date)).join(" · ")}</td>
                <td className="nowrap">{visit.confirmed_date ? `${visit.slot_start.slice(0, 5)} – ${visit.slot_end.slice(0, 5)}` : <Link href="/visits" className="table-link">À choisir</Link>}</td>
                <td><Pill status={VISIT_STATUSES[visit.status]} /></td>
                <td className="nowrap">{formatDate(visit.created_at, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Options 24 h" hint="Maisons bloquées temporairement par l’étudiant." count={holds.length} empty="Aucune option.">
        <table className="data-table">
          <thead><tr><th>Maison</th><th>Statut</th><th>Expire le</th><th>Créée le</th></tr></thead>
          <tbody>
            {holds.map((hold) => (
              <tr key={hold.id}>
                <td><Link href={`/properties/${hold.listing_id}`} className="table-link">{hold.title}</Link></td>
                <td><Pill status={HOLD_STATUSES[hold.status]} /></td>
                <td className="nowrap">{formatDate(hold.expires_at, true)}</td>
                <td className="nowrap">{formatDate(hold.created_at, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Dossiers de location" hint="Réservations, contrats et emménagements." count={cases.length} empty="Aucun dossier.">
        <table className="data-table">
          <thead><tr><th>Référence</th><th>Maison</th><th>Statut</th><th>Complet</th><th>Ouvert le</th></tr></thead>
          <tbody>
            {cases.map((item) => (
              <tr key={item.id}>
                <td className="mono">{item.reference}</td>
                <td>{item.listing_id ? <Link href={`/properties/${item.listing_id}`} className="table-link">{item.title}</Link> : "—"}</td>
                <td><Pill status={CASE_STATUSES[item.status]} />{item.needs_action && <small>Action requise</small>}</td>
                <td>{item.is_complete ? "Oui" : "Non"}</td>
                <td className="nowrap">{formatDate(item.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Historique des modifications" hint="Changements de coordonnées et de mot de passe, par l’étudiant ou l’équipe. La valeur du mot de passe n’est jamais conservée."
        count={changes.length} empty="Aucune modification depuis l’inscription.">
        <table className="data-table">
          <thead><tr><th>Date</th><th>Champ</th><th>Ancienne valeur</th><th>Nouvelle valeur</th><th>Par</th></tr></thead>
          <tbody>
            {changes.map((change) => (
              <tr key={change.id}>
                <td className="nowrap">{formatDate(change.created_at, true)}</td>
                <td><strong>{PROFILE_FIELD_LABELS[change.field] ?? change.field}</strong></td>
                <td>{change.field === "password" ? "••••••" : display(change.field, change.old_value) || "—"}</td>
                <td>{change.field === "password" ? "Modifié" : display(change.field, change.new_value) || "—"}</td>
                <td>{change.changed_by_role === "staff" ? `Équipe · ${change.changed_by_name ?? "—"}` : change.changed_by_role === "student" ? "L’étudiant" : "Système"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
    </div>
  );
}
