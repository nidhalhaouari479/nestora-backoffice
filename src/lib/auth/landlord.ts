import { cache } from "react";
import { redirect } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getAuthUser } from "./session";

import type { LandlordMode } from "@/lib/catalog-shared";

export type LandlordAccount = {
  id: string; userId: string; fullName: string; companyName: string | null; email: string; reference: string;
  // direct = client responsable (full student details) ; delegated = mandat complet (name + phone only).
  mode: LandlordMode; bankName: string | null; rib: string | null;
};

type LandlordRow = {
  id: string; user_id: string; full_name: string; company_name: string | null; email: string | null; reference: string;
  management_mode?: LandlordMode | null; bank_name?: string | null; rib?: string | null;
};

// Client (landlord) signed in to the client portal: an active landlord linked to this Auth user.
export const getLandlordAccount = cache(async (): Promise<LandlordAccount | null> => {
  const auth = await getAuthUser("client");
  if (!auth) return null;
  const { data } = await getSupabaseAdmin().from("landlords")
    .select("*")
    .eq("user_id", auth.userId).eq("is_active", true).maybeSingle();
  const row = data as LandlordRow | null;
  if (!row) return null;
  return { id: row.id, userId: row.user_id, fullName: row.full_name, companyName: row.company_name, email: row.email ?? auth.email, reference: row.reference,
    // Before migration 202611090006 the columns do not exist: the safest type (name + phone only) applies.
    mode: row.management_mode === "direct" ? "direct" : "delegated",
    bankName: row.bank_name ?? null, rib: row.rib ?? null,
  };
});

export async function requireLandlord() {
  const account = await getLandlordAccount();
  if (!account) redirect("/client/login");
  return account;
}
