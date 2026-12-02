import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownUp, Gift, Search, Users, WalletCards } from "lucide-react";
import { requireStaff } from "@/lib/auth/session";
import { formatDate } from "@/lib/students";
import {
  ACCOUNT_TYPES, MISSING_MIGRATION, REFERRAL_STATUS, TRANSACTION_KINDS, accountHref, formatTnd,
  listReferrals, listWalletTransactions, listWallets,
} from "@/lib/wallets";
import { Select } from "@/components/admin/Select";
import { AccountCell, ReferralsTable, TransactionsTable } from "./WalletParts";

export const metadata: Metadata = { title: "Wallet" };

const TABS = [
  { id: "wallets", label: "Portefeuilles" },
  { id: "transactions", label: "Mouvements" },
  { id: "referrals", label: "Parrainages" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default async function WalletsPage({ searchParams }: PageProps<"/wallets">) {
  await requireStaff("wallets");
  const params = await searchParams;
  const read = (key: string) => (typeof params[key] === "string" ? (params[key] as string).trim() : "");
  const tab: Tab = TABS.some((item) => item.id === read("tab")) ? (read("tab") as Tab) : "wallets";
  const q = read("q");
  const type = Object.hasOwn(ACCOUNT_TYPES, read("type")) ? read("type") : "";
  const kind = Object.hasOwn(TRANSACTION_KINDS, read("kind")) ? read("kind") : "";
  const status = Object.hasOwn(REFERRAL_STATUS, read("status")) ? read("status") : "";
  const from = read("from");
  const to = read("to");

  // Summary always; the list of the active tab only.
  const overview = await listWallets(tab === "wallets" ? q : "", tab === "wallets" ? type : "");
  const transactions = tab === "transactions" ? await listWalletTransactions({ q, kind, from, to }) : null;
  const referrals = tab === "referrals" ? await listReferrals(q, status) : null;
  const error = overview.error ?? transactions?.error ?? referrals?.error;
  const summary = overview.data?.summary;
  const filtered = Boolean(q || type || kind || status || from || to);

  const kpis = [
    { tone: "teal", icon: WalletCards, label: "Solde total en circulation", value: formatTnd(summary?.total_balance_tnd), hint: `${summary?.with_balance ?? 0} portefeuille${(summary?.with_balance ?? 0) > 1 ? "s" : ""} avec un solde sur ${summary?.wallets ?? 0}` },
    { tone: "blue", icon: Gift, label: "Montants de départ versés", value: formatTnd(summary?.start_total_tnd), hint: "Crédités une fois à la création" },
    { tone: "sand", icon: Users, label: "Gains de parrainage versés", value: formatTnd(summary?.referral_total_tnd), hint: `${summary?.referrals_rewarded ?? 0} récompensé${(summary?.referrals_rewarded ?? 0) > 1 ? "s" : ""} · ${summary?.referrals_pending ?? 0} en attente` },
    { tone: "yellow", icon: ArrowDownUp, label: "Crédité ce mois-ci", value: formatTnd(summary?.month_total_tnd), hint: `${summary?.transactions ?? 0} mouvement${(summary?.transactions ?? 0) > 1 ? "s" : ""} au total` },
  ];

  const tabHref = (id: Tab) => (id === "wallets" ? "/wallets" : `/wallets?tab=${id}`);
  const tabCount: Record<Tab, number | undefined> = {
    wallets: summary?.wallets,
    transactions: summary?.transactions,
    referrals: summary ? summary.referrals_rewarded + summary.referrals_pending + summary.referrals_cancelled : undefined,
  };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Étudiants</p>
          <h2>Wallet</h2>
          <p>Portefeuilles de tous les comptes, chaque mouvement avec le solde avant et après, et les parrainages avec le dossier et le paiement qui les déclenchent.</p>
        </div>
      </div>

      {error && <p className="notice notice-error flash" role="alert">{error === "forbidden" ? "Accès refusé : permission wallets.view requise." : MISSING_MIGRATION}</p>}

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

      <nav className="tabs" aria-label="Vue du wallet">
        {TABS.map((item) => (
          <Link key={item.id} href={tabHref(item.id)} className="tab" aria-current={tab === item.id ? "page" : undefined}>
            {item.label}{tabCount[item.id] !== undefined && <span className="tab-count">{tabCount[item.id]}</span>}
          </Link>
        ))}
      </nav>

      <section className="panel table-panel">
        <form className="table-filters" role="search">
          {tab !== "wallets" && <input type="hidden" name="tab" value={tab} />}
          <label className="filter-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Rechercher</span>
            <input name="q" defaultValue={q} placeholder={tab === "referrals" ? "Code, nom, email ou dossier" : "Nom, email, téléphone ou code"} />
          </label>
          {tab === "wallets" && (
            <Select name="type" defaultValue={type} aria-label="Type de compte">
              <option value="">Tous les comptes</option>
              {Object.entries(ACCOUNT_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
          )}
          {tab === "transactions" && (
            <>
              <Select name="kind" defaultValue={kind} aria-label="Type de mouvement">
                <option value="">Tous les mouvements</option>
                {Object.entries(TRANSACTION_KINDS).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
              </Select>
              <label className="filter-date"><span>Du</span><input type="date" name="from" defaultValue={from} /></label>
              <label className="filter-date"><span>au</span><input type="date" name="to" defaultValue={to} /></label>
            </>
          )}
          {tab === "referrals" && (
            <Select name="status" defaultValue={status} aria-label="Statut">
              <option value="">Tous les statuts</option>
              {Object.entries(REFERRAL_STATUS).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
            </Select>
          )}
          <button type="submit" className="button-outline">Filtrer</button>
          {filtered && <Link href={tabHref(tab)} className="text-link">Effacer</Link>}
        </form>

        {tab === "wallets" && (() => {
          const wallets = overview.data?.wallets ?? [];
          if (wallets.length === 0) return <p className="panel-empty">{filtered ? "Aucun portefeuille ne correspond à ces filtres." : "Aucun portefeuille pour le moment."}</p>;
          return (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr><th>Compte</th><th>Code</th><th>Solde</th><th>Total crédité</th><th>Mouvements</th><th>Parrainages (parrain)</th><th>Code utilisé</th><th>Créé le</th><th><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  {wallets.map((wallet) => {
                    const profile = accountHref(wallet.account);
                    return (
                      <tr key={wallet.user_id}>
                        <td><AccountCell account={wallet.account} showType /></td>
                        <td className="mono">{wallet.referral_code}</td>
                        <td className="nowrap"><strong>{formatTnd(wallet.balance_tnd)}</strong></td>
                        <td className="nowrap">{formatTnd(wallet.total_credited_tnd)}<small>Départ {formatTnd(wallet.start_amount_tnd)}</small></td>
                        <td>{wallet.transactions}<small>{wallet.last_movement_at ? `Dernier : ${formatDate(wallet.last_movement_at)}` : "—"}</small></td>
                        <td className="nowrap">{wallet.referrals_rewarded} récompensé{wallet.referrals_rewarded > 1 ? "s" : ""}{wallet.referrals_pending > 0 && <small>{wallet.referrals_pending} en attente</small>}</td>
                        <td className="mono">{wallet.used_code ?? "—"}</td>
                        <td className="nowrap">{formatDate(wallet.created_at)}</td>
                        <td className="table-actions">
                          <span className="contract-actions">
                            {profile && <Link href={profile} className="button-outline button-small">Fiche</Link>}
                            <Link href={`/wallets/${wallet.user_id}`} className="table-link">Voir le wallet</Link>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })()}

        {tab === "transactions" && ((transactions?.data ?? []).length === 0
          ? <p className="panel-empty">{filtered ? "Aucun mouvement ne correspond à ces filtres." : "Aucun mouvement pour le moment."}</p>
          : <div className="table-scroll"><TransactionsTable items={transactions!.data!} /></div>)}

        {tab === "referrals" && ((referrals?.data ?? []).length === 0
          ? <p className="panel-empty">{filtered ? "Aucun parrainage ne correspond à ces filtres." : "Aucun code de parrainage utilisé pour le moment."}</p>
          : <div className="table-scroll"><ReferralsTable items={referrals!.data!} /></div>)}
      </section>

      {tab === "transactions" && (transactions?.data?.length ?? 0) >= 500 && <p className="form-hint">Affichage limité aux 500 mouvements les plus récents : affine avec les filtres.</p>}
    </div>
  );
}

