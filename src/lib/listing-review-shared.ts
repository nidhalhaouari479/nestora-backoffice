// House verification (maquette « Feature 02 »): the 5 checks done before a house can be approved.
// Same keys as public.staff_listing_set_check / listing_check_missing (migration 202612120005).
export const REVIEW_CHECKS = [
  { key: "address", label: "Adresse et localisation vérifiées", desc: "Comparer l’adresse réelle, la ville et le quartier avec la fiche Maison.", icon: "map" },
  { key: "details", label: "Description et caractéristiques conformes", desc: "Confirmer le type de logement, la description et les caractéristiques annoncées.", icon: "clipboard" },
  { key: "photos", label: "Photos représentatives du logement", desc: "Contrôler que les photos montrent le logement proposé et correspondent à son état.", icon: "image" },
  { key: "terms", label: "Capacité et prix contrôlés", desc: "Valider le nombre de places, le loyer et les informations de tarification affichées.", icon: "users" },
  { key: "physical", label: "Contrôle physique / état du bien réalisé", desc: "Enregistrer la date, le contrôleur et une note courte de vérification sur place.", icon: "shield" },
] as const;

export type ReviewCheckKey = (typeof REVIEW_CHECKS)[number]["key"];
export type ReviewChecks = Partial<Record<ReviewCheckKey, boolean>>;

// Free key / value lines added by the team (listings.extra_info, migration 202612140001).
export type ExtraInfo = { label: string; value: string };
export const EXTRA_INFO_LIMITS = { rows: 30, label: 60, value: 300 } as const;
