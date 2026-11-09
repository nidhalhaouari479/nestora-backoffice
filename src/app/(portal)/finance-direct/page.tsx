import type { Metadata } from "next";
import { requireStaff } from "@/lib/auth/session";
import { ModeFinancePage } from "@/components/landlord/ModeFinancePage";

export const metadata: Metadata = { title: "Finances · clients responsables" };

// Clients who collect the rent themselves and pay Nestora a monthly commission.
export default async function FinanceDirectPage({ searchParams }: PageProps<"/finance-direct">) {
  const staff = await requireStaff("finance-direct");
  return <ModeFinancePage mode="direct" query={await searchParams} canManage={staff.permissions.includes("landlord_finance.manage")} />;
}
