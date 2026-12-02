import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { signContractDocuments } from "@/lib/storage";
import type { LandlordMode } from "./catalog-shared";
import type { LandlordContract, LeaseContract, Statement } from "./landlord-shared";

// Contracts and finances of one client. Team pages pass the staff client (RLS), the client
// portal passes the service-role client after requireLandlord() (always filtered on landlord_id).

type Db = SupabaseClient;

export type LandlordRecords = { contracts: LandlordContract[]; leases: LeaseContract[]; statements: Statement[]; missingTables: boolean };

// landlordId = null → every client (team pages "Contrats & finances").
export async function loadLandlordRecords(db: Db, landlordId: string | null, options: { mode?: LandlordMode } = {}): Promise<LandlordRecords> {
  const client = "landlords(full_name, reference)";
  let contractsQuery = db.from("landlord_contracts").select(`*, ${client}`).order("start_date", { ascending: false });
  let leasesQuery = db.from("lease_contracts").select(`*, listings(title), ${client}`).order("start_date", { ascending: false });
  let statementsQuery = db.from("landlord_statements").select(`*, lease_contracts(reference, student_id, student_name, listings(title)), ${client}`)
    .order("month", { ascending: false }).limit(2000);
  if (landlordId) {
    contractsQuery = contractsQuery.eq("landlord_id", landlordId);
    leasesQuery = leasesQuery.eq("landlord_id", landlordId);
    statementsQuery = statementsQuery.eq("landlord_id", landlordId);
  }
  if (options.mode) statementsQuery = statementsQuery.eq("management_mode", options.mode);
  const [contracts, leases, statements] = await Promise.all([contractsQuery, leasesQuery, statementsQuery]);
  const missingTables = [contracts, leases, statements].some((result) => result.error);

  type Client = { landlords: { full_name: string; reference: string } | null };
  const ref = ({ landlords }: Client) => ({ landlord_name: landlords?.full_name ?? "Client", landlord_reference: landlords?.reference ?? "" });
  type LeaseRow = Omit<LeaseContract, "listing_title"> & Client & { listings: { title: string } | null };
  type StatementRow = Omit<Statement, "lease_reference" | "listing_title" | "student_name" | "student_id"> & Client & {
    lease_contracts: { reference: string; student_id: string | null; student_name: string; listings: { title: string } | null } | null;
  };

  // Uploaded documents live in a private bucket: document_url becomes a signed link (1 h).
  const contractRows = (contracts.data ?? []) as (LandlordContract & Client)[];
  const leaseRows = (leases.data ?? []) as LeaseRow[];
  const signed = await signContractDocuments([...contractRows, ...leaseRows].map((row) => row.document_path ?? ""));
  const doc = (row: { document_path?: string | null; document_url: string | null }) => (row.document_path ? signed.get(row.document_path) ?? null : row.document_url);

  return {
    missingTables,
    contracts: contractRows.map(({ landlords, ...row }) => ({
      ...row, ...ref({ landlords }), commission_rate: Number(row.commission_rate), client_commission_rate: Number(row.client_commission_rate ?? 0), document_url: doc(row),
    })),
    leases: leaseRows.map(({ listings, landlords, ...row }) => ({ ...row, ...ref({ landlords }), listing_title: listings?.title ?? "Maison", document_url: doc(row) })),
    statements: ((statements.data ?? []) as StatementRow[]).map(({ lease_contracts: lease, landlords, ...row }) => ({
      ...row,
      ...ref({ landlords }),
      commission_rate: Number(row.commission_rate),
      commission_tnd: Number(row.commission_tnd),
      net_to_landlord_tnd: Number(row.net_to_landlord_tnd),
      client_commission_rate: Number(row.client_commission_rate ?? 0),
      client_commission_tnd: Number(row.client_commission_tnd ?? 0),
      partner_discount_pct: Number(row.partner_discount_pct ?? 0),
      partner_discount_tnd: Number(row.partner_discount_tnd ?? 0),
      lease_reference: lease?.reference ?? "—",
      listing_title: lease?.listings?.title ?? "Maison",
      student_name: lease?.student_name ?? "Étudiant",
      student_id: lease?.student_id ?? null,
    })),
  };
}

export function activeContract(contracts: LandlordContract[]) {
  return contracts.find((contract) => contract.status === "active") ?? null;
}

// ---------------------------------------------------------------------------
// Students seen by a client. The type of client decides what leaves the server:
// direct → every contact detail; delegated → name and phone only.
// ---------------------------------------------------------------------------

export type StudentContact = {
  name: string;
  phone: string;
  // Only for clients in direct mode.
  details?: { email: string | null; university: string | null; gender: string | null; channel: string | null };
};

type ProfileRow = {
  user_id: string; first_name: string; last_name: string; phone_country_code: string; phone_number: string;
  email: string | null; gender: string | null; preferred_channel: string | null; universities: { short_name: string | null; name: string } | null;
};

const GENDERS: Record<string, string> = { female: "Fille", male: "Garçon" };
const CHANNELS: Record<string, string> = { whatsapp: "WhatsApp", sms: "SMS", email: "E-mail" };

export async function studentContacts(studentIds: string[], mode: LandlordMode): Promise<Map<string, StudentContact>> {
  const ids = [...new Set(studentIds.filter(Boolean))];
  if (ids.length === 0) return new Map();
  const { data } = await getSupabaseAdmin().from("student_profiles")
    .select("user_id, first_name, last_name, phone_country_code, phone_number, email, gender, preferred_channel, universities(short_name, name)")
    .in("user_id", ids);
  return new Map(((data ?? []) as unknown as ProfileRow[]).map((row) => {
    const contact: StudentContact = {
      name: `${row.first_name} ${row.last_name}`.trim(),
      phone: `${row.phone_country_code} ${row.phone_number}`.trim(),
    };
    if (mode === "direct") {
      contact.details = {
        email: row.email,
        university: row.universities?.short_name ?? row.universities?.name ?? null,
        gender: row.gender ? GENDERS[row.gender] ?? row.gender : null,
        channel: row.preferred_channel ? CHANNELS[row.preferred_channel] ?? row.preferred_channel : null,
      };
    }
    return [row.user_id, contact];
  }));
}
