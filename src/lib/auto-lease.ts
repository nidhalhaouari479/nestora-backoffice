import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { todayInTunis } from "@/lib/calendar";
import { addDays } from "@/lib/calendar-shared";
import { logContractEvent } from "@/lib/contract-events";
import { logFinanceEvent } from "@/lib/finance";

// Booking payment confirmed → the student contract (lease_contracts) is created right away, as a draft
// (« Brouillon »): the team then checks its terms, adds the signed document and runs the move-in.
// Terms come from the rental case and the house; they stay editable while the contract is a draft.

type Actor = { userId: string; fullName: string };
export type AutoLeaseResult =
  | { status: "created"; id: string; reference: string }
  | { status: "exists"; reference: string }
  | { status: "skipped"; reason: string };

type PaymentRow = { id: string; reference: string; rental_case_id: string | null };
type CaseRow = { id: string; reference: string; listing_id: string | null; student_id: string | null; student_name: string };
type ListingRow = {
  id: string; title: string; landlord_id: string | null; available_from: string | null;
  price_tnd: number; sale_price_tnd: number | null; base_price_tnd: number | null; base_sale_price_tnd: number | null;
};

export async function createDraftLeaseForPayment(paymentId: string, actor: Actor): Promise<AutoLeaseResult> {
  const admin = getSupabaseAdmin();
  const skip = async (reason: string, payment?: PaymentRow): Promise<AutoLeaseResult> => {
    if (payment) await logFinanceEvent("booking_payment", payment.id, "Contrat non créé automatiquement", `${reason} Crée-le depuis « Contrats étudiants ».`, actor);
    return { status: "skipped", reason };
  };

  const { data: paymentData } = await admin.from("payments").select("id, reference, rental_case_id").eq("id", paymentId).maybeSingle();
  const payment = paymentData as PaymentRow | null;
  if (!payment?.rental_case_id) return skip("Paiement sans dossier de location.", payment ?? undefined);

  // Already a contract for this rental case (not cancelled): nothing to create.
  const { data: existing } = await admin.from("lease_contracts").select("reference").eq("rental_case_id", payment.rental_case_id)
    .neq("status", "cancelled").limit(1).maybeSingle();
  if (existing) return { status: "exists", reference: (existing as { reference: string }).reference };

  const { data: caseData } = await admin.from("rental_cases").select("id, reference, listing_id, student_id, student_name").eq("id", payment.rental_case_id).maybeSingle();
  const rentalCase = caseData as CaseRow | null;
  if (!rentalCase?.listing_id) return skip("Dossier de location sans maison.", payment);

  const { data: listingData } = await admin.from("listings").select("*").eq("id", rentalCase.listing_id).maybeSingle();
  const listing = listingData as ListingRow | null;
  if (!listing?.landlord_id) return skip("La maison n’est associée à aucun client.", payment);

  const { data: landlordData } = await admin.from("landlords").select("id, management_mode").eq("id", listing.landlord_id).maybeSingle();
  const landlord = landlordData as { id: string; management_mode: string | null } | null;
  if (!landlord) return skip("Client de la maison introuvable.", payment);

  let phone = "";
  if (rentalCase.student_id) {
    const { data: profile } = await admin.from("student_profiles").select("phone_country_code, phone_number").eq("user_id", rentalCase.student_id).maybeSingle();
    const p = profile as { phone_country_code: string | null; phone_number: string | null } | null;
    if (p?.phone_number) phone = `${p.phone_country_code ?? ""} ${p.phone_number}`.trim();
  }
  if (phone.replace(/\D/g, "").length < 8) return skip("Numéro de téléphone de l’étudiant manquant.", payment);

  // Rent shown to the student (with the AlmaDwell percentage) and the owner's share entered in the backoffice.
  const rent = listing.sale_price_tnd ?? listing.price_tnd;
  const ownerRent = Math.min(listing.base_sale_price_tnd ?? listing.base_price_tnd ?? rent, rent);
  // Starts when the house is available (today at the earliest), for one year.
  const today = todayInTunis();
  const start = listing.available_from && listing.available_from > today ? listing.available_from : today;
  const end = addDays(`${Number(start.slice(0, 4)) + 1}${start.slice(4)}`, -1);

  const { data, error } = await admin.from("lease_contracts").insert({
    landlord_id: landlord.id, listing_id: listing.id, rental_case_id: rentalCase.id, student_id: rentalCase.student_id,
    student_name: rentalCase.student_name, student_phone: phone,
    monthly_rent_tnd: rent, owner_rent_tnd: ownerRent, deposit_tnd: 0,
    start_date: start, end_date: end, status: "draft", collected_by: landlord.management_mode === "direct" ? "direct" : "delegated",
    notes: `Créé automatiquement à la confirmation du paiement ${payment.reference} (dossier ${rentalCase.reference}). Vérifie les dates, la caution et le loyer avant la mise en vigueur.`,
    created_by: actor.userId,
  } as never).select("id, reference").single();
  if (error || !data) return skip(`Création impossible (${error?.message ?? "erreur inconnue"}).`, payment);

  const lease = data as { id: string; reference: string };
  await logContractEvent("lease", lease.id, `Contrat créé en brouillon à la confirmation du paiement ${payment.reference}`, actor);
  await logFinanceEvent("booking_payment", payment.id, "Contrat étudiant créé", `${lease.reference} · brouillon, conditions à vérifier`, actor);
  return { status: "created", ...lease };
}
