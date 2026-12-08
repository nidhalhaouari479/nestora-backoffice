import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Tone } from "@/lib/ops";

// « Wallet » screens (migrations 202611250001 + 202611250002). Read only: balances change only in
// the database (start amount at creation, referral rewards when a booking payment is confirmed).

export type WalletAccount = {
  user_id: string;
  type: "student" | "landlord" | "staff";
  name: string | null;
  email: string | null;
  phone: string | null;
  profile_id: string | null;
  landlord_id: string | null;
};

export type TransactionKind = "start_bonus" | "referral_owner" | "referral_user";
export type ReferralStatus = "pending" | "rewarded" | "cancelled";

export type WalletSummary = {
  wallets: number; total_balance_tnd: number; with_balance: number; start_total_tnd: number; referral_total_tnd: number;
  month_total_tnd: number; transactions: number; referrals_rewarded: number; referrals_pending: number; referrals_cancelled: number;
};

export type WalletRow = {
  user_id: string; referral_code: string; balance_tnd: number; start_amount_tnd: number; created_at: string; account: WalletAccount;
  total_credited_tnd: number; transactions: number; last_movement_at: string | null;
  referrals_rewarded: number; referrals_pending: number; used_code: string | null;
};

export type Referral = {
  id: string; code: string; status: ReferralStatus; created_at: string; rewarded_at: string | null; cancelled_at: string | null;
  owner_reward_tnd: number; user_reward_tnd: number; owner: WalletAccount | null; used_by: WalletAccount | null;
  case: { id: string; reference: string; status: string; listing_id: string | null; listing_title: string | null } | null;
  payment: {
    id: string; reference: string; review_status: string; amount_tnd: number; verified_amount_tnd: number | null;
    reconciled_at: string | null; verifier_name: string | null; bank_reference: string | null; submitted_at: string;
  } | null;
};

export type WalletTransaction = {
  id: string; created_at: string; kind: TransactionKind; label: string;
  amount_tnd: number; balance_before_tnd: number; balance_after_tnd: number;
  wallet_code: string; account: WalletAccount; referral_id: string | null;
  referral: { code: string; status: ReferralStatus; case_reference: string | null } | null;
};

export type WalletTransactionDetail = Omit<WalletTransaction, "referral"> & { referral: Referral | null };

export type WalletDetail = {
  user_id: string; referral_code: string; balance_tnd: number; start_amount_tnd: number; created_at: string; updated_at: string;
  account: WalletAccount; total_credited_tnd: number; total_debited_tnd: number;
  transactions: WalletTransaction[]; referrals: Referral[];
};

export const TRANSACTION_KINDS: Record<TransactionKind, { label: string; tone: Tone }> = {
  start_bonus: { label: "Montant de départ", tone: "info" },
  referral_owner: { label: "Gain parrain", tone: "success" },
  referral_user: { label: "Gain filleul", tone: "success" },
};

export const REFERRAL_STATUS: Record<ReferralStatus, { label: string; tone: Tone }> = {
  pending: { label: "En attente du paiement", tone: "warning" },
  rewarded: { label: "Récompensé", tone: "success" },
  cancelled: { label: "Annulé", tone: "neutral" },
};

export const ACCOUNT_TYPES: Record<WalletAccount["type"], string> = {
  student: "Étudiant",
  landlord: "Client propriétaire",
  staff: "Équipe AlmaDwell",
};

export const PAYMENT_REVIEW: Record<string, { label: string; tone: Tone }> = {
  missing: { label: "Preuve manquante", tone: "warning" },
  pending: { label: "À vérifier", tone: "warning" },
  mismatch: { label: "Écart", tone: "danger" },
  duplicate: { label: "Doublon", tone: "danger" },
  issue: { label: "Contesté", tone: "danger" },
  failed: { label: "Échoué", tone: "danger" },
  verified: { label: "Confirmé", tone: "success" },
  cancelled: { label: "Annulé", tone: "neutral" },
  refunded: { label: "Remboursé", tone: "neutral" },
};

export const MISSING_MIGRATION = "Wallet indisponible : applique les migrations 202611250001_wallet_referrals.sql et 202611250002_wallets_backoffice.sql.";

export function formatTnd(value: number | string | null | undefined) {
  return `${new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(value ?? 0))} TND`;
}

export function signedTnd(value: number | string) {
  const amount = Number(value);
  return `${amount > 0 ? "+" : amount < 0 ? "−" : ""}${formatTnd(Math.abs(amount))}`;
}

export function accountName(account: WalletAccount | null | undefined) {
  return account?.name || account?.email || "Compte sans nom";
}

// Where the account itself is managed in the backoffice (student or client page).
export function accountHref(account: WalletAccount | null | undefined) {
  if (!account) return null;
  if (account.type === "landlord" && account.landlord_id) return `/landlords/${account.landlord_id}`;
  if (account.type === "student" && account.profile_id) return `/students/${account.profile_id}`;
  return null;
}

async function call<T>(fn: string, args: Record<string, unknown>): Promise<{ data: T | null; error: string | null }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc(fn, args as never);
  if (error) {
    console.warn(`[wallets] ${fn}: ${error.code} ${error.message}`);
    return { data: null, error: error.code === "42501" ? "forbidden" : error.message };
  }
  return { data: data as T, error: null };
}

export function listWallets(search: string, type: string) {
  return call<{ summary: WalletSummary; wallets: WalletRow[] }>("staff_wallets", { p_search: search, p_type: type });
}

export function listWalletTransactions(filters: { q: string; kind: string; from: string; to: string }) {
  const date = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);
  return call<WalletTransaction[]>("staff_wallet_transactions", {
    p_search: filters.q, p_kind: filters.kind, p_from: date(filters.from), p_to: date(filters.to), p_limit: 500,
  });
}

export function listReferrals(search: string, status: string) {
  return call<Referral[]>("staff_referrals", { p_search: search, p_status: status });
}

export function getWallet(userId: string) {
  return call<WalletDetail | null>("staff_wallet_detail", { p_user: userId });
}

export function getWalletTransaction(id: string) {
  return call<WalletTransactionDetail | null>("staff_wallet_transaction", { p_id: id });
}
