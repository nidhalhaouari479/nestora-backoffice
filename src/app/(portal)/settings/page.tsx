import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Flash } from "@/components/admin/Flash";
import { SettingsForm, type AppSettings } from "./SettingsForm";

export const metadata: Metadata = { title: "Réglages" };

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  await requireStaff("settings");
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("app_settings").select("*").eq("id", true).maybeSingle();
  const row = data as Partial<AppSettings> | null;
  const settings: AppSettings = {
    company_bank_name: row?.company_bank_name ?? "", company_rib: row?.company_rib ?? "", visit_fee_tnd: row?.visit_fee_tnd ?? 0,
    listing_markup_pct: Number(row?.listing_markup_pct ?? 0), client_commission_pct: Number(row?.client_commission_pct ?? 0),
    start_wallet: Number(row?.start_wallet ?? 5), referral_owner_reward: Number(row?.referral_owner_reward ?? 5),
    referral_user_reward: Number(row?.referral_user_reward ?? 5), updated_at: row?.updated_at ?? null,
  };

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Paramètres</p>
          <h2>Réglages</h2>
          <p>Coordonnées bancaires affichées aux étudiants, pourcentages AlmaDwell (étudiant et client), prix d’une visite payante, portefeuille et parrainage.</p>
        </div>
      </div>

      <Flash saved={params.saved} />
      {row && row.listing_markup_pct === undefined && <p className="notice notice-error flash" role="alert">Pourcentage indisponible : applique la migration 202611090007_listing_markup.sql.</p>}
      {row && row.client_commission_pct === undefined && <p className="notice notice-error flash" role="alert">Pourcentage client indisponible : applique la migration 202611250006_client_commission.sql.</p>}
      {row && row.start_wallet === undefined && <p className="notice notice-error flash" role="alert">Portefeuille indisponible : applique la migration 202611250001_wallet_referrals.sql.</p>}
      {error && <p className="notice notice-error flash" role="alert">Réglages indisponibles : applique la migration 202611090003_rules_and_settings.sql.</p>}

      <SettingsForm settings={settings} />

      {settings.updated_at && (
        <p className="form-hint">Dernière modification : {new Intl.DateTimeFormat("fr-FR", { timeZone: "Africa/Tunis", dateStyle: "long", timeStyle: "short" }).format(new Date(settings.updated_at))}</p>
      )}
    </div>
  );
}
