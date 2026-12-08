import { createSupabaseServerClient } from "@/lib/supabase/server";

// Administrative history of a contract (client ↔ AlmaDwell or student lease), shown on its record.
// Logging never blocks the action: a missing table (migration 202611240001) is only reported.

export type ContractKind = "client" | "lease";
export type ContractEvent = { id: string; message: string; actor_name: string; created_at: string };

export async function logContractEvent(kind: ContractKind, contractId: string, message: string, actor: { userId: string; fullName: string }) {
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.from("contract_events").insert({
      contract_kind: kind, contract_id: contractId, message, actor_id: actor.userId, actor_name: actor.fullName,
    } as never);
    if (error) console.error(`[contract_events] ${error.message}`);
  } catch (error) {
    console.error("[contract_events]", error);
  }
}

export async function loadContractEvents(kind: ContractKind, contractId: string): Promise<ContractEvent[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("contract_events").select("id, message, actor_name, created_at")
    .eq("contract_kind", kind).eq("contract_id", contractId).order("created_at", { ascending: false }).limit(100);
  return (data ?? []) as ContractEvent[];
}

const stamp = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
export function eventStamp(iso: string) {
  return stamp.format(new Date(iso));
}
