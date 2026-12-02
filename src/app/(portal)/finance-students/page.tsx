import { redirect } from "next/navigation";

// Ancienne page « Finances » : remplacée par « booking-payments » (menu Contrats & finances).
export default function LegacyFinancePage() {
  redirect("/booking-payments");
}
