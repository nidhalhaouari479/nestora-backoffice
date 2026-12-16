import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ListingVerification } from "./catalog-shared";
import type { ExtraInfo, ReviewChecks } from "./listing-review-shared";

// Data of the house verification page (/properties/[id]/verification).

export type ListingReview = {
  id: string;
  title: string;
  listing_type: string;
  listing_type_custom: string | null;
  neighborhood: string;
  city: string;
  maps_url: string | null;
  status: string;
  verification_status: ListingVerification;
  verification_note: string | null;
  verification_updated_at: string | null;
  review_checks: ReviewChecks;
  inspection_by: string | null;
  inspection_date: string | null;
  inspection_notes: string | null;
  extra_info: ExtraInfo[];
  price_tnd: number;
  base_price_tnd?: number;
  capacity: number;
  available_places: number;
  landlord: { id: string; full_name: string; is_active: boolean; verification_status?: string } | null;
  faculties: string[];
  photos: { url: string; alt: string }[];
};

export type ReviewEvent = { id: string; tone: "ok" | "wait" | "bad"; title: string; detail: string; actor_name: string | null; created_at: string };

export async function getListingReview(id: string): Promise<{ listing: ListingReview; events: ReviewEvent[]; reviewer: string | null } | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("listings")
    .select("*, landlords(id, full_name, is_active, verification_status), listing_universities(universities(short_name, name)), listing_photos(url, alt, sort_order)")
    .eq("id", id).maybeSingle();
  if (!data) return null;
  type Row = Omit<ListingReview, "landlord" | "faculties" | "photos"> & {
    landlords: ListingReview["landlord"];
    listing_universities: { universities: { short_name: string | null; name: string } | null }[];
    listing_photos: { url: string; alt: string; sort_order: number }[];
  };
  const row = data as unknown as Row;
  const { landlords, listing_universities: links, listing_photos: photos, ...rest } = row;

  const [{ data: events }, reviewer] = await Promise.all([
    supabase.from("listing_verification_events").select("id, tone, title, detail, actor_name, created_at").eq("listing_id", id).order("created_at", { ascending: false }).limit(100),
    row.verification_status === "approved" ? approverName(id) : Promise.resolve(null),
  ]);

  return {
    listing: {
      ...rest,
      verification_status: rest.verification_status ?? "pending",
      review_checks: rest.review_checks ?? {},
      extra_info: Array.isArray(rest.extra_info) ? rest.extra_info : [], // [] until migration 202612140001 is applied
      landlord: landlords,
      faculties: links.map((link) => link.universities?.short_name ?? link.universities?.name ?? "").filter(Boolean),
      photos: [...photos].sort((a, b) => a.sort_order - b.sort_order).map(({ url, alt }) => ({ url, alt })),
    },
    events: (events ?? []) as ReviewEvent[],
    reviewer,
  };
}

// Who approved: the last « Vérification approuvée » event.
async function approverName(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("listing_verification_events").select("actor_name").eq("listing_id", id)
    .eq("title", "Vérification approuvée").order("created_at", { ascending: false }).limit(1).maybeSingle();
  return (data as { actor_name: string | null } | null)?.actor_name ?? null;
}

// The 3 publication conditions (same rule as public.staff_listing_publish).
export function eligibility(listing: ListingReview, reviewer: string | null) {
  const landlordOk = Boolean(listing.landlord?.is_active && listing.landlord.verification_status === "approved");
  const placesOk = listing.capacity > 0 && listing.available_places > 0;
  return [
    {
      ok: listing.verification_status === "approved", title: "Vérification de la maison approuvée", href: undefined as string | undefined,
      detail: listing.verification_status === "approved" ? `Validée par ${reviewer ?? "l’administration"}` : "La revue de la maison doit être approuvée.",
    },
    {
      ok: landlordOk, title: "Propriétaire approuvé", href: !landlordOk && listing.landlord ? `/landlords?q=${encodeURIComponent(listing.landlord.full_name)}` : undefined,
      detail: landlordOk ? `${listing.landlord!.full_name} · contrôle propriétaire validé` : listing.landlord ? `${listing.landlord.full_name} · vérification du client à approuver (fiche client).` : "La maison n’a pas de client.",
    },
    {
      ok: placesOk, title: "Au moins une place réservable", href: undefined as string | undefined,
      detail: placesOk ? `${listing.available_places} place(s) disponible(s) sur ${listing.capacity}` : "Aucune place disponible à publier.",
    },
  ];
}
