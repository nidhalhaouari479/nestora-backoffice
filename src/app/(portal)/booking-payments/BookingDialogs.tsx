"use client";

import { useState } from "react";
import { AlertTriangle, Check, Eye, Lock, ShieldCheck, Upload } from "lucide-react";
import { ActionDialog, ConfirmCheck, FieldBox, InfoDialog } from "@/components/admin/ActionDialog";
import { Select } from "@/components/admin/Select";
import { RECIPIENT, VERIFY_METHODS, VERIFY_SOURCES, day, tnd } from "@/lib/finance-shared";
import { attachProofAction, reportAnomalyAction, verifyPaymentAction } from "./actions";

export type BookingPaymentView = {
  id: string; reference: string; obligation: string; booking: string; student: string; expected: number; claimed: number | null;
  claimedRef: string | null; recipient: string; issue: string | null; proofName: string | null; proofUrl: string | null; proofIsPdf: boolean;
  verifiedAmount: number | null; bankRef: string | null; transactionDate: string | null; method: string | null; source: string | null;
  verifier: string | null; verifiedAt: string | null;
};

function Context({ items }: { items: [string, string][] }) {
  return (
    <div className="fin-context">
      {items.map(([label, value]) => <div key={label}><small>{label}</small><strong>{value}</strong></div>)}
    </div>
  );
}

export function AttachProofDialog({ payment, returnTo, label, buttonClass = "button-outline", disabled = false }: {
  payment: BookingPaymentView; returnTo: string; label: React.ReactNode; buttonClass?: string; disabled?: boolean;
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  return (
    <ActionDialog label={label} buttonClass={buttonClass} disabled={disabled} title="Ajouter un justificatif" description={`Échéance ${payment.obligation} · ${payment.student}`}
      action={attachProofAction} submitLabel="Enregistrer la preuve" footerNote="Le statut restera À vérifier." wide>
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="id" value={payment.id} />
          <input type="hidden" name="return_to" value={returnTo} />
          <div className="form-field wide"><Context items={[["Montant attendu", tnd(payment.expected)], ["Destinataire", RECIPIENT[payment.recipient] ?? payment.recipient]]} /></div>
          <FieldBox label="Fichier justificatif *" htmlFor="proof-file" error={state?.fieldErrors?.file} wide
            hint={payment.proofName ? `Fichier actuel : ${payment.proofName}. Sans nouveau fichier, il est conservé.` : "PDF, PNG ou JPG · 10 Mo max."}>
            <label className="file-pick">
              <Upload size={16} aria-hidden="true" />
              <span>{fileName ?? "Choisir un fichier (PDF, PNG ou JPG)"}</span>
              <input id="proof-file" name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="sr-only"
                onChange={(event) => setFileName(event.target.files?.[0]?.name ?? null)} />
            </label>
          </FieldBox>
          <FieldBox label="Montant indiqué *" htmlFor="proof-amount" error={state?.fieldErrors?.amount}>
            <input id="proof-amount" name="amount" type="number" min="0.01" step="0.01" placeholder="Ex. 300" defaultValue={(state?.values?.amount as string) ?? payment.claimed ?? ""} />
          </FieldBox>
          <FieldBox label="Référence figurant sur la preuve" htmlFor="proof-ref">
            <input id="proof-ref" name="claimed_reference" maxLength={60} placeholder="Référence du virement" defaultValue={(state?.values?.claimed_reference as string) ?? payment.claimedRef ?? ""} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}

export function ProofViewer({ payment }: { payment: BookingPaymentView }) {
  return (
    <InfoDialog label={<><Eye size={15} aria-hidden="true" />Voir</>} title="Justificatif envoyé" description="Lecture seule" wide
      footerNote="Aucune confirmation depuis ce document.">
      <div className="proof-paper">
        <div className="proof-paper-head"><div><small>Justificatif de paiement</small><strong>{payment.proofName}</strong></div><span className="pill pill-warning">À vérifier</span></div>
        {payment.proofUrl && (payment.proofIsPdf
          ? <iframe src={payment.proofUrl} title="Justificatif" className="proof-frame" />
          // eslint-disable-next-line @next/next/no-img-element
          : <img src={payment.proofUrl} alt="Justificatif transmis" className="proof-image" />)}
        <dl className="fin-grid-list">
          <div><dt>Montant déclaré</dt><dd>{payment.claimed !== null ? tnd(payment.claimed) : "—"}</dd></div>
          <div><dt>Référence déclarée</dt><dd>{payment.claimedRef ?? "—"}</dd></div>
          <div><dt>Émetteur déclaré</dt><dd>{payment.student}</dd></div>
          <div><dt>Dossier associé</dt><dd>{payment.booking}</dd></div>
        </dl>
        {payment.proofUrl && <a href={payment.proofUrl} target="_blank" rel="noreferrer" className="text-link">Ouvrir le fichier dans un nouvel onglet</a>}
      </div>
      <p className="notice notice-yellow">Ce document ne prouve pas à lui seul que les fonds ont été reçus.</p>
    </InfoDialog>
  );
}

export function VerifyDialog({ payment, returnTo, operator, today }: { payment: BookingPaymentView; returnTo: string; operator: string; today: string }) {
  return (
    <ActionDialog label={<><ShieldCheck size={16} aria-hidden="true" />Vérifier le paiement</>} buttonClass="button-dark" title="Vérifier le paiement"
      description={`Contrôle indépendant · ${payment.obligation}`} action={verifyPaymentAction} footerNote={`Opérateur : ${operator}`}
      submitLabel={<><Check size={16} aria-hidden="true" />Enregistrer le contrôle</>} wide>
      {(state) => {
        const value = (key: string, fallback = "") => (state?.values?.[key] as string | undefined) ?? fallback;
        return (
          <div className="form-grid">
            <input type="hidden" name="id" value={payment.id} />
            <input type="hidden" name="return_to" value={returnTo} />
            <div className="form-field wide"><Context items={[["Échéance attendue", tnd(payment.expected)], ["Compte / destinataire", RECIPIENT[payment.recipient] ?? payment.recipient]]} /></div>
            <FieldBox label="Source consultée *" htmlFor="v-source" wide>
              <Select id="v-source" name="source" defaultValue={value("source")}>
                <option value="">Sélectionner une source de contrôle</option>
                {VERIFY_SOURCES.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </Select>
            </FieldBox>
            <FieldBox label="Montant réellement reçu (TND) *" htmlFor="v-amount">
              <input id="v-amount" name="amount" type="number" min="0.01" step="0.01" placeholder={`Ex. ${payment.expected}`} defaultValue={value("amount")} />
            </FieldBox>
            <FieldBox label="Date de transaction *" htmlFor="v-date">
              <input id="v-date" name="transaction_date" type="date" max={today} defaultValue={value("transaction_date", today)} />
            </FieldBox>
            <FieldBox label="Référence bancaire / prestataire *" htmlFor="v-ref">
              <input id="v-ref" name="bank_reference" maxLength={60} placeholder="Référence de la transaction" defaultValue={value("bank_reference")} />
            </FieldBox>
            <FieldBox label="Méthode *" htmlFor="v-method">
              <Select id="v-method" name="method" defaultValue={value("method")}>
                <option value="">Choisir une méthode</option>
                {VERIFY_METHODS.map((method) => <option key={method} value={method}>{method}</option>)}
              </Select>
            </FieldBox>
            <FieldBox label="Note de contrôle (facultatif)" htmlFor="v-note" wide>
              <textarea id="v-note" name="note" rows={2} maxLength={500} placeholder="Précision utile en cas d'écart ou de paiement direct..." defaultValue={value("note")} />
            </FieldBox>
            <ConfirmCheck name="confirm" title="J'ai contrôlé le mouvement dans une source indépendante."
              detail="Une capture d'écran, un reçu transmis ou une déclaration seule ne suffisent pas." />
          </div>
        );
      }}
    </ActionDialog>
  );
}

export function AnomalyDialog({ payment, returnTo }: { payment: BookingPaymentView; returnTo: string }) {
  return (
    <ActionDialog label={<><AlertTriangle size={16} aria-hidden="true" />Signaler une anomalie</>} title="Signaler une anomalie" description={`Dossier ${payment.booking} · ${payment.student}`}
      action={reportAnomalyAction} submitLabel="Enregistrer l'anomalie" cancelLabel="Retour" footerNote="La réservation restera non payée." danger>
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="id" value={payment.id} />
          <input type="hidden" name="return_to" value={returnTo} />
          <div className="form-field wide"><Context items={[["Échéance", payment.obligation], ["Montant attendu", tnd(payment.expected)]]} /></div>
          <FieldBox label="Motif de l'anomalie *" htmlFor="a-kind" error={state?.fieldErrors?.note} wide>
            <Select id="a-kind" name="kind" defaultValue={(state?.values?.kind as string) ?? "issue"}>
              <option value="issue">Contesté</option>
              <option value="failed">Échoué</option>
            </Select>
            <textarea name="note" rows={4} maxLength={500} aria-label="Motif" placeholder="Décrivez l'écart, la référence suspecte ou la difficulté constatée..."
              defaultValue={(state?.values?.note as string) ?? payment.issue ?? ""} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}

export function ReconciliationDialog({ payment }: { payment: BookingPaymentView }) {
  const rows: [string, string][] = [
    ["Référence indépendante", payment.bankRef ?? "—"],
    ["Date de la transaction", day(payment.transactionDate)],
    ["Source consultée", payment.source ?? "—"],
    ["Méthode", payment.method ?? "—"],
    ["Vérificateur", payment.verifier ?? "—"],
    ["Date de vérification", payment.verifiedAt ?? "—"],
  ];
  return (
    <InfoDialog label={<><Eye size={15} aria-hidden="true" />Voir le rapprochement</>} title="Rapprochement confirmé" description={`Dossier ${payment.booking} · Lecture seule`} wide>
      <Context items={[["Montant confirmé", tnd(payment.verifiedAmount)], ["Échéance", payment.obligation]]} />
      <dl className="fin-grid-list">
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <p className="fin-band band-ok"><Lock size={15} aria-hidden="true" />Le paiement confirmé n&apos;est pas modifiable ici. Toute correction relève de la procédure financière dédiée.</p>
    </InfoDialog>
  );
}
