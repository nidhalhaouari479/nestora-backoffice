// Constants and types usable from both server and client components.

export const LISTING_TYPES = [
  { value: "s0", label: "S+0 (studio)" },
  { value: "s1", label: "S+1" },
  { value: "s2", label: "S+2" },
  { value: "s3", label: "S+3" },
  { value: "private_room", label: "Chambre privée" },
  { value: "private_foyer", label: "Foyer privé" },
  { value: "other", label: "Autre (à préciser)" },
] as const;

export const LISTING_STATUSES = [
  { value: "draft", label: "Brouillon", tone: "neutral" },
  { value: "published", label: "Publiée", tone: "success" },
  { value: "rented", label: "Louée", tone: "info" },
  // Set by the client from their portal, or by the team (migration 202612070001).
  { value: "unavailable", label: "Non disponible", tone: "warning" },
  { value: "archived", label: "Archivée", tone: "warning" },
] as const;

// House verification (migration 202612120004), separate from publication: only an approved house can be published.
export const LISTING_VERIFICATION = {
  pending: { label: "En attente", tone: "warning" },
  approved: { label: "Approuvée", tone: "success" },
  rejected: { label: "Rejetée", tone: "danger" },
} as const;
export type ListingVerification = keyof typeof LISTING_VERIFICATION;

export const LISTING_GENDERS = [
  { value: "girls", label: "Filles" },
  { value: "boys", label: "Garçons" },
  { value: "all", label: "Tous" },
] as const;

// Lists managed on the "Caractéristiques" page; each house turns items on and fills a value.
// value: "minutes" = number required, "required" = text required, "optional" = text optional, "none" = no value.
export const FEATURE_KINDS = [
  { value: "nearby", label: "À proximité", add: "Ajouter une proximité", input: "minutes", valueLabel: "Minutes" },
  { value: "equipment", label: "Équipements", add: "Ajouter un équipement", input: "optional", valueLabel: "Précision (optionnelle)" },
  { value: "trust", label: "Confiance", add: "Ajouter un critère de confiance", input: "none", valueLabel: "" },
  { value: "condition", label: "Conditions", add: "Ajouter une condition", input: "required", valueLabel: "Valeur" },
  { value: "highlight", label: "Mise en avant sur l’accueil", add: "Ajouter une mise en avant", input: "none", valueLabel: "" },
] as const;

export type FeatureKind = (typeof FEATURE_KINDS)[number]["value"];

export function featureKind(value: string) {
  return FEATURE_KINDS.find((kind) => kind.value === value);
}

export type Feature = {
  id: string;
  kind: FeatureKind;
  code: string;
  name: string;
  icon: string;
  sort_order: number;
  is_active: boolean;
};

export type ListingStatus = (typeof LISTING_STATUSES)[number]["value"];
export type ListingType = (typeof LISTING_TYPES)[number]["value"];

export function listingTypeLabel(value: string, custom?: string | null) {
  if (value === "other") return custom?.trim() || "Autre";
  return LISTING_TYPES.find((type) => type.value === value)?.label ?? value;
}

export function listingStatus(value: string) {
  return LISTING_STATUSES.find((status) => status.value === value) ?? LISTING_STATUSES[0];
}

export function slugify(value: string) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "maison";
}

// Checked by the team from the client list: Approuvé → À vérifier → Refusé → Approuvé.
export type LandlordVerification = "pending" | "approved" | "rejected";

export type Landlord = {
  id: string;
  reference: string;
  full_name: string;
  company_name: string | null;
  phone: string;
  email: string | null;
  national_id: string | null;
  tax_id?: string | null; // matricule fiscal (migration 202611250007)
  verification_status?: LandlordVerification; // migration 202611250008
  address: string | null;
  notes: string;
  is_active: boolean;
  user_id: string | null; // client portal account (email + password set by the team)
  management_mode: LandlordMode;
  bank_name: string | null;
  rib: string | null;
  created_at: string;
};

// direct = client responsable (encaisse le loyer, paie une commission) ; delegated = mandat complet AlmaDwell.
export type LandlordMode = "direct" | "delegated";

export type Faculty = {
  id: string;
  name: string;
  short_name: string | null;
  city: string;
  areas: string[];
  image_url: string | null;
  image_position: string;
  sort_order: number;
  is_active: boolean;
  // Partner faculty (migration 202611250009): discount on the rent for the first months of a lease.
  is_partner?: boolean;
  partner_discount_pct?: number | null;
  partner_discount_months?: number | null;
};

export type ListingRow = {
  id: string;
  slug: string;
  title: string;
  listing_type: string;
  neighborhood: string;
  city: string;
  price_tnd: number;
  base_price_tnd?: number;
  listing_type_custom?: string | null;
  status: string;
  verification_status?: ListingVerification; // migration 202612120004
  available_places: number;
  updated_at: string;
  landlords: { id: string; full_name: string } | null;
  listing_universities: { university_id: string; universities: { short_name: string | null; name: string } | null }[];
  listing_photos: { url: string; sort_order: number }[];
};

export type ListingDetail = {
  id: string;
  slug: string;
  title: string;
  short_title: string;
  headline: string;
  tagline: string;
  description: string;
  listing_type: string;
  landlord_id: string | null;
  neighborhood: string;
  city: string;
  maps_url: string | null; // lien affiché aux étudiants
  private_maps_url?: string | null; // adresse exacte, équipe seulement (listing_private_info)
  listing_type_custom?: string | null; // type saisi quand listing_type = other
  video_url?: string | null; // vidéo de présentation (migration 202612160005)
  price_tnd: number; // prix affiché = prix saisi + pourcentage AlmaDwell (calculé par la base)
  sale_price_tnd: number | null;
  base_price_tnd?: number; // prix saisi (migration 202611090007)
  base_sale_price_tnd?: number | null;
  gender: string;
  service_included: boolean;
  walk_minutes: number;
  capacity: number;
  available_places: number;
  hold_slots_total: number;
  hold_slots_available: number;
  available_from: string;
  status: string;
  verification_status?: ListingVerification; // migration 202612120004
  verified_onsite: boolean;
  address_verified: boolean;
  photos_verified: boolean;
  landlord_verified: boolean;
  confidence_score: number | null;
  listing_universities: { university_id: string }[];
  listing_photos: { url: string; alt: string; position: string; sort_order: number }[];
  listing_feature_values: { feature_id: string; value: string }[];
};

// Same formula as public.marked_up_price: entered price + AlmaDwell percentage, rounded to the dinar.
export function markedUpPrice(base: number, pct: number) {
  return Math.round((base * (100 + pct)) / 100);
}

// What the client receives: entered price − client percentage (same rounding as the monthly statements).
export function clientNetPrice(base: number, clientPct: number) {
  return Math.round(base * (100 - clientPct)) / 100;
}
