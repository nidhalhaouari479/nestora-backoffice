import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { formatDate } from "@/lib/students";
import { MISSING_MIGRATION, accountHref, accountName, formatTnd, getWallet, isStudentWallet } from "@/lib/wallets";
import { ReferralsTable, TablePanel, TransactionsTable } from "../WalletParts";

export const metadata: Metadata = { title: "Wallet · détail" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function WalletDetailPage({ params }: PageProps<"/wallets/[userId]">) {
  await requireStaff("wallets");
  const { userId } = await params;
  if (!UUID.test(userId)) notFound();
  const { data: wallet, error } = await getWallet(userId);
  if (error) {
    return (
      <div className="page">
        <p className="eyebrow"><Link href="/wallets" className="table-link"><ArrowLeft size={13} aria-hidden="true" />Wallet</Link></p>
        <p className="notice notice-error flash" role="alert">{error === "forbidden" ? "Accès refusé : permission wallets.view requise." : MISSING_MIGRATION}</p>
      </div>
    );
  }
  // Clients and the team have no wallet (left over only until migration 202612140003 is applied).
  if (!wallet || !isStudentWallet(wallet.account)) notFound();

  const { account } = wallet;
  const profile = accountHref(account);
  const asOwner = wallet.referrals.filter((item) => item.owner?.user_id === wallet.user_id);
  const asUser = wallet.referrals.filter((item) => item.used_by?.user_id === wallet.user_id);
  const ownerGains = wallet.transactions.filter((item) => item.kind === "referral_owner").reduce((sum, item) => sum + Number(item.amount_tnd), 0);
  const userGains = wallet.transactions.filter((item) => item.kind === "referral_user").reduce((sum, item) => sum + Number(item.amount_tnd), 0);

  const info: [string, ReactNode][] = [
    ["Titulaire", profile ? <Link key="p" href={profile} className="text-link">{accountName(account)}</Link> : accountName(account)],
    ["Email", account.email ?? "—"],
    ["Téléphone", account.phone ?? "—"],
    ["Code de parrainage", <span key="c" className="mono">{wallet.referral_code}</span>],
    ["Solde actuel", <strong key="b">{formatTnd(wallet.balance_tnd)}</strong>],
    ["Montant de départ", formatTnd(wallet.start_amount_tnd)],
    ["Total crédité", formatTnd(wallet.total_credited_tnd)],
    ["Total débité", formatTnd(wallet.total_debited_tnd)],
    ["Gains comme parrain", `${formatTnd(ownerGains)} · ${asOwner.filter((item) => item.status === "rewarded").length} récompensé(s), ${asOwner.filter((item) => item.status === "pending").length} en attente`],
    ["Gain comme filleul", asUser.length ? `${formatTnd(userGains)} · code ${asUser[0].code}` : "Aucun code utilisé"],
    ["Portefeuille créé le", formatDate(wallet.created_at, true)],
    ["Dernière mise à jour", formatDate(wallet.updated_at, true)],
    ["Identifiant compte", <span key="u" className="mono">{wallet.user_id}</span>],
  ];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow"><Link href="/wallets" className="table-link"><ArrowLeft size={13} aria-hidden="true" />Wallet</Link></p>
          <h2>{accountName(account)} · {formatTnd(wallet.balance_tnd)}</h2>
          <p>Code <span className="mono">{wallet.referral_code}</span> · Étudiant{account.email ? ` · ${account.email}` : ""}</p>
        </div>
        {profile && <Link href={profile} className="button-outline">Fiche étudiant</Link>}
      </div>

      <section className="panel table-panel">
        <header className="panel-header table-panel-header">
          <div>
            <h3>Portefeuille</h3>
            <p>Le solde ne change que par la base : montant de départ à la création, puis gains de parrainage à la confirmation des paiements de réservation.</p>
          </div>
        </header>
        <dl className="info-list">
          {info.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </section>

      <TablePanel title="Historique des mouvements" hint="Du plus récent au plus ancien, avec le solde avant et après chaque mouvement."
        count={wallet.transactions.length} empty="Aucun mouvement sur ce portefeuille.">
        <TransactionsTable items={wallet.transactions} showAccount={false} />
      </TablePanel>

      <TablePanel title="Parrainages" hint="Locations faites avec le code de ce compte (parrain) ou avec un code saisi par ce compte (filleul)."
        count={wallet.referrals.length} empty="Aucun parrainage.">
        <ReferralsTable items={wallet.referrals} />
      </TablePanel>
    </div>
  );
}
