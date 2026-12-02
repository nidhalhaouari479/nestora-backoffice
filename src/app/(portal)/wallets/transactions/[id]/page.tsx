import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { formatDate } from "@/lib/students";
import {
  ACCOUNT_TYPES, MISSING_MIGRATION, PAYMENT_REVIEW, REFERRAL_STATUS, TRANSACTION_KINDS,
  accountName, formatTnd, getWalletTransaction, signedTnd, type WalletAccount,
} from "@/lib/wallets";
import { Amount, Pill } from "../../WalletParts";

export const metadata: Metadata = { title: "Wallet · mouvement" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CASE_STATUS: Record<string, string> = {
  open: "Ouvert", payment_review: "Paiement à vérifier", contract: "Contrat", move_in: "Emménagement", closed: "Terminé", cancelled: "Annulé",
};

function Panel({ title, hint, rows }: { title: string; hint: string; rows: [string, ReactNode][] }) {
  return (
    <section className="panel table-panel">
      <header className="panel-header table-panel-header">
        <div><h3>{title}</h3><p>{hint}</p></div>
      </header>
      <dl className="info-list">
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
    </section>
  );
}

function AccountLink({ account }: { account: WalletAccount | null }) {
  if (!account) return <>—</>;
  return <><Link href={`/wallets/${account.user_id}`} className="text-link">{accountName(account)}</Link> <span className="muted">· {ACCOUNT_TYPES[account.type]}{account.email ? ` · ${account.email}` : ""}</span></>;
}

export default async function WalletTransactionPage({ params }: PageProps<"/wallets/transactions/[id]">) {
  await requireStaff("wallets");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { data: item, error } = await getWalletTransaction(id);
  if (error) {
    return (
      <div className="page">
        <p className="eyebrow"><Link href="/wallets?tab=transactions" className="table-link"><ArrowLeft size={13} aria-hidden="true" />Mouvements</Link></p>
        <p className="notice notice-error flash" role="alert">{error === "forbidden" ? "Accès refusé : permission wallets.view requise." : MISSING_MIGRATION}</p>
      </div>
    );
  }
  if (!item) notFound();
  const { referral } = item;

  const movement: [string, ReactNode][] = [
    ["Type", <Pill key="k" status={TRANSACTION_KINDS[item.kind]} />],
    ["Montant", <Amount key="a" value={item.amount_tnd} />],
    ["Solde avant", formatTnd(item.balance_before_tnd)],
    ["Solde après", <strong key="s">{formatTnd(item.balance_after_tnd)}</strong>],
    ["Date", formatDate(item.created_at, true)],
    ["Libellé", item.label],
    ["Portefeuille", <AccountLink key="w" account={item.account} />],
    ["Code du portefeuille", <span key="c" className="mono">{item.wallet_code}</span>],
    ["Identifiant du mouvement", <span key="i" className="mono">{item.id}</span>],
  ];

  const origin: [string, ReactNode][] = item.kind === "start_bonus"
    ? [
      ["Origine", "Montant de départ crédité une seule fois, à la création du portefeuille"],
      ["Règle", "Réglages → Portefeuille & parrainage → Montant de départ (valeur au moment de la création)"],
    ]
    : referral
      ? [
        ["Code utilisé", <span key="c" className="mono">{referral.code}</span>],
        ["Statut du parrainage", <Pill key="s" status={REFERRAL_STATUS[referral.status]} />],
        ["Parrain (propriétaire du code)", <AccountLink key="o" account={referral.owner} />],
        ["Gain du parrain", formatTnd(referral.owner_reward_tnd)],
        ["Filleul (a utilisé le code)", <AccountLink key="u" account={referral.used_by} />],
        ["Gain du filleul", formatTnd(referral.user_reward_tnd)],
        ["Code saisi le", formatDate(referral.created_at, true)],
        ["Récompensé le", formatDate(referral.rewarded_at, true)],
      ]
      : [["Origine", "Parrainage supprimé"]];

  const rental: [string, ReactNode][] = referral?.case
    ? [
      ["Dossier", <span key="r" className="mono">{referral.case.reference}</span>],
      ["Statut du dossier", CASE_STATUS[referral.case.status] ?? referral.case.status],
      ["Maison", referral.case.listing_id ? <Link key="l" href={`/properties/${referral.case.listing_id}`} className="text-link">{referral.case.listing_title ?? "Maison"}</Link> : "—"],
      ...(referral.payment ? [
        ["Paiement de réservation", <Link key="p" href={`/booking-payments?id=${referral.payment.id}`} className="text-link mono">{referral.payment.reference}</Link>],
        ["Statut du paiement", <Pill key="ps" status={PAYMENT_REVIEW[referral.payment.review_status]} />],
        ["Montant déclaré", formatTnd(referral.payment.amount_tnd)],
        ["Montant constaté", referral.payment.verified_amount_tnd !== null ? formatTnd(referral.payment.verified_amount_tnd) : "—"],
        ["Référence bancaire", referral.payment.bank_reference ? <span key="b" className="mono">{referral.payment.bank_reference}</span> : "—"],
        ["Vérifié par", referral.payment.verifier_name ?? "—"],
        ["Rapproché le", formatDate(referral.payment.reconciled_at, true)],
      ] as [string, ReactNode][] : [["Paiement de réservation", "—"] as [string, ReactNode]]),
    ]
    : [];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow"><Link href={`/wallets/${item.account.user_id}`} className="table-link"><ArrowLeft size={13} aria-hidden="true" />{accountName(item.account)}</Link></p>
          <h2>{TRANSACTION_KINDS[item.kind]?.label ?? item.kind} · {signedTnd(item.amount_tnd)}</h2>
          <p>{item.label} · {formatDate(item.created_at, true)}</p>
        </div>
      </div>

      <Panel title="Mouvement" hint="Écriture enregistrée par la base ; elle ne peut pas être modifiée." rows={movement} />
      <Panel title="Origine" hint={item.kind === "start_bonus" ? "Pourquoi ce montant a été crédité." : "Le parrainage qui a déclenché ce crédit."} rows={origin} />
      {rental.length > 0 && <Panel title="Location et paiement" hint="Le gain est crédité quand l’équipe confirme le paiement de réservation de ce dossier." rows={rental} />}
    </div>
  );
}
