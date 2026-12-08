"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth/session";
import { audit } from "@/lib/auth/audit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Marks a client request as handled (or reopens it).
export async function setClientRequestDoneAction(id: string, done: boolean): Promise<{ error?: string }> {
  const staff = await requirePermission("properties.manage", "client-requests");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("listing_change_requests")
    .update({ status: done ? "done" : "open", handled_by: done ? staff.userId : null, handled_at: done ? new Date().toISOString() : null } as never)
    .eq("id", id).select("id");
  if (error || !data?.length) return { error: "Mise à jour impossible. Vérifie tes droits et réessaie." };
  await audit("client_request_handled", staff.userId, "client-requests", { id, done });
  revalidatePath("/client-requests");
  return {};
}
