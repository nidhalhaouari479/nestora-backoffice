import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth/session";
import { ModeFinancePage } from "@/components/landlord/ModeFinancePage";

export const metadata: Metadata = { title: "Finances · mandat Nestora" };

// Clients who gave Nestora full management: Nestora collects the rent, keeps its fee and pays out the rest.
export default async function FinanceDelegatedPage({ searchParams }: PageProps<"/finance-delegated">) {
  const staff = await requireStaff("finance-delegated");
  return <ModeFinancePage mode="delegated" query={await searchParams} canManage={staff.permissions.includes("landlord_finance.manage")} />;
}
