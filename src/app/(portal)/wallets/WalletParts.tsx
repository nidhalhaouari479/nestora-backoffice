import Link from "next/link";
import type { ReactNode } from "react";
import type { Tone } from "@/lib/ops";
import { formatDate } from "@/lib/students";
import {
  ACCOUNT_TYPES, PAYMENT_REVIEW, REFERRAL_STATUS, TRANSACTION_KINDS, accountName, formatTnd, signedTnd,
  type Referral, type WalletAccount, type WalletTransaction,
} from "@/lib/wallets";

export function Pill({ status }: { status?: { label: string; tone: Tone } }) {
  return <span className={`pill pill-${status?.tone ?? "neutral"}`}>{status?.label ?? "—"}</span>;
}

export function TablePanel({ title, hint, count, empty, children }: { title: string; hint: string; count: number; empty: string; children: ReactNode }) {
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

// Name + e-mail, linked to the wallet page of the account.
export function AccountCell({ account, showType = false }: { account: WalletAccount | null; showType?: boolean }) {
  if (!account) return <>—</>;
  return (
    <>
      <Link href={`/wallets/${account.user_id}`} className="text-link">{accountName(account)}</Link>
      <small>{showType ? `${ACCOUNT_TYPES[account.type]} · ` : ""}{account.email ?? "—"}</small>
    </>
  );
}

export function Amount({ value }: { value: number }) {
  return <strong className={`wallet-amount ${Number(value) >= 0 ? "is-credit" : "is-debit"}`}>{signedTnd(value)}</strong>;
}

export function TransactionsTable({ items, showAccount = true }: { items: WalletTransaction[]; showAccount?: boolean }) {
  return (
    <table className="data-table">
      <thead>
        <tr>
          <th>Date</th>{showAccount && <th>Compte</th>}<th>Type</th><th>Détail</th><th>Montant</th><th>Solde avant → après</th><th>Parrainage</th>
          <th><span className="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id}>
            <td className="nowrap">{formatDate(item.created_at, true)}</td>
            {showAccount && <td><AccountCell account={item.account} /></td>}
            <td><Pill status={TRANSACTION_KINDS[item.kind]} /></td>
            <td>{item.label}</td>
            <td className="nowrap"><Amount value={item.amount_tnd} /></td>
            <td className="nowrap">{formatTnd(item.balance_before_tnd)} → <strong>{formatTnd(item.balance_after_tnd)}</strong></td>
            <td>{item.referral ? <><span className="mono">{item.referral.code}</span><small>{item.referral.case_reference ?? "—"}</small></> : <span className="muted">—</span>}</td>
            <td className="table-actions"><Link href={`/wallets/transactions/${item.id}`} className="table-link">Détails</Link></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ReferralsTable({ items }: { items: Referral[] }) {
  return (
    <table className="data-table">
      <thead>
        <tr><th>Code</th><th>Parrain (propriétaire du code)</th><th>Filleul (a utilisé le code)</th><th>Dossier · Maison</th><th>Paiement de réservation</th><th>Gains</th><th>Statut</th><th>Date</th></tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id}>
            <td className="mono">{item.code}</td>
            <td><AccountCell account={item.owner} /></td>
            <td><AccountCell account={item.used_by} /></td>
            <td>{item.case ? <><span className="mono">{item.case.reference}</span><small>{item.case.listing_title ?? "—"}</small></> : "—"}</td>
            <td>{item.payment
              ? <><Link href={`/booking-payments?id=${item.payment.id}`} className="text-link mono">{item.payment.reference}</Link><small><Pill status={PAYMENT_REVIEW[item.payment.review_status]} /></small></>
              : <span className="muted">—</span>}</td>
            <td className="nowrap"><small>Parrain {formatTnd(item.owner_reward_tnd)}</small><small>Filleul {formatTnd(item.user_reward_tnd)}</small></td>
            <td><Pill status={REFERRAL_STATUS[item.status]} /></td>
            <td className="nowrap">{formatDate(item.rewarded_at ?? item.cancelled_at ?? item.created_at, true)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
