"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { notify } from "@/components/FeedbackHost";

const MESSAGES: Record<string, string> = {
  created: "Enregistrement créé.",
  updated: "Modifications enregistrées.",
  activated: "Réactivé.",
  deactivated: "Désactivé.",
  deleted: "Supprimé.",
  confirmed: "Visite confirmée.",
  cancelled: "Demande annulée.",
  completed: "Visite marquée comme effectuée.",
  movein: "Emménagement terminé · contrat en vigueur.",
  proof: "Justificatif enregistré. Le paiement n'est pas confirmé.",
  reservation_validated: "Réservation validée : le dossier passe en « Contrat en préparation » et l’étudiant est prévenu.",
  verified: "Paiement confirmé après rapprochement indépendant.",
  verified_contract: "Paiement confirmé. Le contrat étudiant a été créé en brouillon : vérifie ses conditions dans « Contrats étudiants ».",
  verified_no_contract: "Paiement confirmé, mais le contrat étudiant n’a pas pu être créé automatiquement (motif dans l’historique du paiement). Crée-le depuis « Contrats étudiants ».",
  mismatch: "Écart enregistré. Échéance non marquée payée.",
  duplicate: "Doublon détecté : confirmation bloquée.",
  anomaly: "Anomalie enregistrée sans confirmation de paiement.",
  generated: "Échéances créées, sans doublon.",
  rent_verified: "Encaissement vérifié ajouté au relevé mensuel.",
  rent_reported: "Déclaration propriétaire enregistrée, distincte des encaissements AlmaDwell.",
  rent_checked: "Déclaration vérifiée : paiement confirmé.",
  reminder: "Relance consignée.",
  scheduled: "Versement programmé. Aucun règlement n’a encore été confirmé.",
  unscheduled: "Programmation annulée. Le solde reste dû.",
  payout: "Versement au propriétaire enregistré.",
  commission: "Encaissement de commission enregistré.",
  disputed: "Litige consigné : règlements bloqués.",
  resolved: "Litige résolu.",
  case_created: "Demande créée et reliée au paiement d’origine.",
  case_submitted: "Proposition transmise au responsable finances. Aucun montant n’a été ajusté.",
  case_approved: "Décision approuvée. En attente de preuve d’exécution.",
  case_refused: "Proposition refusée. Aucune modification financière appliquée.",
  case_done: "Dossier financier clôturé. Les soldes affichés ont été actualisés.",
  hold_cancelled: "Option annulée. L’étudiant est prévenu, sans pénalité.",
  verification_approved: "Document accepté. L’étudiant est prévenu.",
  verification_rejected: "Document refusé. Le motif est envoyé à l’étudiant en notification.",
  verification_correction: "Correction demandée. L’étudiant est prévenu et peut renvoyer un document.",
  name_change_approved: "Nouveau nom appliqué. L’étudiant est prévenu.",
  name_change_rejected: "Modification du nom refusée. Le motif est envoyé à l’étudiant.",
  submissions_approved: "Soumissions validées. L’étudiant est prévenu.",
};

// Confirmation shown as a toast after a redirect (?saved=created|updated|…), then removed from the URL.
export function Flash({ saved }: { saved?: string | string[] }) {
  const key = Array.isArray(saved) ? saved[0] : saved;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!key || !MESSAGES[key]) return;
    notify.success(MESSAGES[key]);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("saved");
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [key, pathname, router, searchParams]);

  return null;
}
