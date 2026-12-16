import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Reads for clients, faculties, features and houses. Reads use the staff session, so RLS decides what each role can see.

export * from "./catalog-shared";
import type { Faculty, Feature, Landlord, ListingDetail, ListingRow } from "./catalog-shared";

function escapeLike(value: string) {
  return value.replace(/[%_,()]/g, " ").trim();
}

export async function listLandlords({ q = "", status = "all", type = "all" }: { q?: string; status?: string; type?: string } = {}) {
  const supabase = await createSupabaseServerClient();
  let query = supabase.from("landlords").select("*, listings(count)").order("created_at", { ascending: false }).limit(200);
  if (status === "active") query = query.eq("is_active", true);
  if (status === "inactive") query = query.eq("is_active", false);
  if (type === "direct" || type === "delegated") query = query.eq("management_mode", type);
  const term = escapeLike(q);
  if (term) query = query.or(`full_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%,reference.ilike.%${term}%`);
  const { data, error } = await query;
  if (error) throw new Error(`landlords: ${error.message}`);
  return (data ?? []) as (Landlord & { listings: { count: number }[] })[];
}

// Counters shown above the client list (every client, whatever the filters).
export async function getLandlordSummary() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("landlords").select("is_active, management_mode");
  const rows = (data ?? []) as { is_active: boolean; management_mode: string | null }[];
  return {
    total: rows.length,
    active: rows.filter((row) => row.is_active).length,
    delegated: rows.filter((row) => (row.management_mode ?? "delegated") === "delegated").length,
    direct: rows.filter((row) => row.management_mode === "direct").length,
  };
}

export async function getLandlord(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("landlords").select("*").eq("id", id).maybeSingle();
  return data as Landlord | null;
}

export async function listActiveLandlords() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("landlords").select("id, full_name, reference, phone, is_active").order("full_name");
  return (data ?? []) as Pick<Landlord, "id" | "full_name" | "reference" | "phone" | "is_active">[];
}

export async function listFaculties({ q = "" }: { q?: string } = {}) {
  const supabase = await createSupabaseServerClient();
  let query = supabase.from("universities").select("*, listing_universities(count)").order("sort_order").order("name");
  const term = escapeLike(q);
  if (term) query = query.or(`name.ilike.%${term}%,short_name.ilike.%${term}%,city.ilike.%${term}%`);
  const { data, error } = await query;
  if (error) throw new Error(`universities: ${error.message}`);
  return (data ?? []) as (Faculty & { listing_universities: { count: number }[] })[];
}

export async function getFaculty(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("universities").select("*").eq("id", id).maybeSingle();
  return data as Faculty | null;
}

export async function listListings({ q = "", status = "all", landlord = "", faculty = "", verification = "" }: { q?: string; status?: string; landlord?: string; faculty?: string; verification?: string } = {}) {
  const supabase = await createSupabaseServerClient();
  const facultyJoin = faculty ? "listing_universities!inner" : "listing_universities";
  let query = supabase.from("listings")
    .select(`*,
      landlords(id, full_name), ${facultyJoin}(university_id, universities(short_name, name)), listing_photos(url, sort_order)`)
    .order("updated_at", { ascending: false }).limit(200);
  if (status !== "all") query = query.eq("status", status);
  if (verification) query = query.eq("verification_status", verification);
  if (landlord) query = query.eq("landlord_id", landlord);
  if (faculty) query = query.eq("listing_universities.university_id", faculty);
  const term = escapeLike(q);
  if (term) query = query.or(`title.ilike.%${term}%,neighborhood.ilike.%${term}%,slug.ilike.%${term}%`);
  const { data, error } = await query;
  if (error) throw new Error(`listings: ${error.message}`);
  return (data ?? []) as unknown as ListingRow[];
}

export async function getListing(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("listings")
    .select("*, listing_universities(university_id), listing_photos(url, alt, position, sort_order), listing_feature_values(feature_id, value)")
    .eq("id", id).maybeSingle();
  if (!data) return null;
  // Private address (team only). Missing before migration 202611090011: ignored.
  const { data: privateInfo } = await supabase.from("listing_private_info").select("private_maps_url").eq("listing_id", id).maybeSingle();
  return { ...(data as ListingDetail), private_maps_url: (privateInfo as { private_maps_url: string | null } | null)?.private_maps_url ?? null };
}

export async function listFeatures(kind?: string) {
  const supabase = await createSupabaseServerClient();
  let query = supabase.from("listing_features").select("*, listing_feature_values(count)").order("sort_order").order("name");
  if (kind) query = query.eq("kind", kind);
  const { data, error } = await query;
  if (error) throw new Error(`listing_features: ${error.message}`);
  return (data ?? []) as (Feature & { listing_feature_values: { count: number }[] })[];
}

export async function getFeature(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("listing_features").select("*").eq("id", id).maybeSingle();
  return data as Feature | null;
}

// Réglages row, read once per request.
const loadSettingsRow = cache(async () => {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("app_settings").select("*").eq("id", true).maybeSingle();
  return data as { listing_markup_pct?: number; client_commission_pct?: number } | null;
});

// Student percentage: ADDED to every house price (Réglages). 0 before migration 202611090007.
export async function getListingMarkupPct() {
  return Number((await loadSettingsRow())?.listing_markup_pct ?? 0);
}

// Client percentage: RETAINED on the price entered for the owner (Réglages). 0 before migration 202611250006.
export async function getClientCommissionPct() {
  return Number((await loadSettingsRow())?.client_commission_pct ?? 0);
}
