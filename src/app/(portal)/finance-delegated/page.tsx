import { redirect } from "next/navigation";

// Ancienne page « Finances » : remplacée par « settlements » (menu Contrats & finances).
export default function LegacyFinancePage() {
  redirect("/settlements");
}
