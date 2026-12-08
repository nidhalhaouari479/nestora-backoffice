import type { Metadata } from "next";
import { requireLandlord } from "@/lib/auth/landlord";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { activeContract, loadLandlordRecords } from "@/lib/landlord-records";
import { LANDLORD_MODES } from "@/lib/landlord-shared";
import { ContractSummary, ContractsTable, TablePanel } from "@/components/landlord/Records";

export const metadata: Metadata = { title: "Contrat AlmaDwell" };

const COMMITMENTS = {
  direct: {
    you: ["Tu es le contact direct de l’étudiant (visites, entrée, problèmes du logement).", "Tu encaisses le loyer et la caution.", "Tu verses chaque mois la commission à AlmaDwell."],
    nestora: ["AlmaDwell publie tes maisons et trouve les étudiants.", "AlmaDwell organise les visites et vérifie les dossiers.", "Tu reçois toutes les coordonnées de tes locataires."],
  },
  delegated: {
    you: ["Tu confies la gestion de tes maisons à AlmaDwell.", "Tu gardes le logement en bon état et disponible aux dates prévues.", "Tu reçois chaque mois le loyer net de frais."],
    nestora: ["AlmaDwell est l’unique interlocuteur des étudiants.", "AlmaDwell signe les contrats, encaisse loyers et cautions.", "AlmaDwell te verse le net et te communique le nom et le numéro des locataires."],
  },
};

export default async function ClientContractPage() {
  const account = await requireLandlord();
  const records = await loadLandlordRecords(getSupabaseAdmin(), account.id);
  const current = activeContract(records.contracts);
  const mode = current?.management_mode ?? account.mode;
  const commitments = COMMITMENTS[mode];

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <h2>Contrat avec AlmaDwell</h2>
          <p>{LANDLORD_MODES[mode].summary}</p>
        </div>
      </div>

      <section className="panel table-panel">
        <header className="panel-header table-panel-header">
          <div><h3>Contrat en vigueur</h3><p>Pour toute modification, contacte ton conseiller AlmaDwell.</p></div>
        </header>
        <ContractSummary contract={current} mode={mode} />
      </section>

      <div className="commitments">
        <section className="panel"><h3>Tes engagements</h3><ul>{commitments.you.map((item) => <li key={item}>{item}</li>)}</ul></section>
        <section className="panel"><h3>Les engagements d’AlmaDwell</h3><ul>{commitments.nestora.map((item) => <li key={item}>{item}</li>)}</ul></section>
      </div>

      <TablePanel title="Historique" hint="Tous tes contrats avec AlmaDwell." count={records.contracts.length} empty="Aucun contrat enregistré pour le moment.">
        <ContractsTable contracts={records.contracts} />
      </TablePanel>
    </div>
  );
}
