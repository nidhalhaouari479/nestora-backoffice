import { redirect } from "next/navigation";

// Ancienne page « Finances » : remplacée par « rents » (menu Contrats & finances).
export default function LegacyFinancePage() {
  redirect("/rents");
}
