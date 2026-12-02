"use client";

import { useState } from "react";
import { ArrowRight, Check, Lock, PenLine, Plus, Receipt, ShieldCheck, X } from "lucide-react";
import { ActionDialog, ConfirmCheck, FieldBox, InfoDialog } from "@/components/admin/ActionDialog";
import { Select } from "@/components/admin/Select";
import { CORRECTION_SOURCES, REFUND_METHODS, round2, tnd2 } from "@/lib/finance-shared";
import { approveCaseAction, createCaseAction, decideCaseAction, executeCaseAction, refuseCaseAction } from "./actions";

export type CaseView = {
  id: string; reference: string; kind: "refund" | "correction"; paymentRef: string; booking: string; student: string; amount: number; expected: number;
  collector: string; method: string | null; bankRef: string | null; date: string | null;
  decision: { kind: string; refund: number | null; retained: number | null; corrected: number | null; note: string | null } | null; approver: string | null;
};

function Strip({ item }: { item: CaseView }) {
  return (
    <div className="form-field wide">
      <div className="fin-context">
        <div><small>Référence du paiement</small><strong>{item.paymentRef} · {item.booking}</strong></div>
        <div><small>Montant reçu</small><strong>{tnd2(item.amount)}</strong></div>
      </div>
    </div>
  );
}

function Hidden({ id, returnTo }: { id: string; returnTo: string }) {
  return <><input type="hidden" name="id" value={id} /><input type="hidden" name="return_to" value={returnTo} /></>;
}

export function DecisionRows({ item }: { item: CaseView }) {
  const d = item.decision;
  if (!d) return null;
  const rows: [string, string, string?][] = d.kind === "correction"
    ? [
      ["Montant enregistré à l’origine", tnd2(item.amount)],
      ["Montant corrigé proposé", tnd2(d.corrected), "big"],
      ["Différence à régulariser", `${Number(d.corrected) - item.amount >= 0 ? "+" : ""}${tnd2(round2(Number(d.corrected) - item.amount))}`, Number(d.corrected) < item.amount ? "neg" : "pos"],
      ["Justification", d.note ?? "—"],
    ]
    : [
      ["Montant reçu à l’origine", tnd2(item.amount)],
      ["Remboursement approuvé / proposé", tnd2(d.refund), "big"],
      ["Somme à conserver", tnd2(d.retained)],
      ["Justification", d.note ?? "—"],
    ];
  if (item.approver) rows.push(["Approuvé par", item.approver]);
  return (
    <dl className="fin-rows">
      {rows.map(([label, value, tone]) => <div key={label}><dt>{label}</dt><dd className={tone ?? ""}>{value}</dd></div>)}
    </dl>
  );
}

export type PaymentOption = { id: string; label: string };

export function NewCaseDialog({ options, returnTo }: { options: PaymentOption[]; returnTo: string }) {
  return (
    <ActionDialog label={<><Plus size={16} aria-hidden="true" />Nouvelle demande</>} buttonClass="button-dark" title="Nouvelle demande financière"
      description="Utiliser uniquement un paiement déjà vérifié" action={createCaseAction} footerNote="Aucun paiement n’est modifié lors de la création."
      submitLabel={<><Plus size={16} aria-hidden="true" />Créer le dossier</>} wide>
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="return_to" value={returnTo} />
          <p className="notice notice-info form-field wide">Les annulations avec versement confirmé passent par cette demande. Ce formulaire sert aussi aux corrections ou cas exceptionnels.</p>
          <FieldBox label="Paiement d’origine *" htmlFor="n-payment" wide>
            <Select id="n-payment" name="payment_id" defaultValue={(state?.values?.payment_id as string) ?? ""}>
              <option value="">Sélectionner un paiement vérifié</option>
              {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </Select>
          </FieldBox>
          <FieldBox label="Type de demande *" htmlFor="n-kind" wide>
            <Select id="n-kind" name="kind" defaultValue={(state?.values?.kind as string) ?? "refund"}>
              <option value="refund">Remboursement après annulation</option>
              <option value="correction">Correction d’un paiement</option>
            </Select>
          </FieldBox>
          <FieldBox label="Raison d’ouverture *" htmlFor="n-reason" wide>
            <textarea id="n-reason" name="reason" rows={3} maxLength={600} placeholder="Pourquoi cette demande est-elle nécessaire ?" defaultValue={(state?.values?.reason as string) ?? ""} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}

export function DecideDialog({ item, returnTo }: { item: CaseView; returnTo: string }) {
  const [decision, setDecision] = useState<"refund" | "retain">("refund");
  const [refund, setRefund] = useState(String(item.amount));
  const refundValue = decision === "retain" ? 0 : Number(refund.replace(",", "."));
  const retained = Number.isFinite(refundValue) ? round2(item.amount - refundValue) : null;
  const correction = item.kind === "correction";
  return (
    <ActionDialog label={<><PenLine size={16} aria-hidden="true" />Définir le traitement</>} buttonClass="button-dark"
      title={correction ? "Proposer une correction" : "Définir le remboursement"} description={`${item.reference} · ${item.student}`} action={decideCaseAction}
      cancelLabel="Retour" footerNote="Validation par un responsable finances distinct." submitLabel={<><ArrowRight size={16} aria-hidden="true" />Soumettre à l’approbation</>} wide>
      {(state) => (
        <div className="form-grid">
          <Hidden id={item.id} returnTo={returnTo} />
          <Strip item={item} />
          {correction ? (
            <>
              <FieldBox label="Montant initial enregistré" htmlFor="d-initial"><input id="d-initial" readOnly value={tnd2(item.amount)} /></FieldBox>
              <FieldBox label="Montant réel corrigé (TND) *" htmlFor="d-corrected">
                <input id="d-corrected" name="corrected" type="number" min="0" step="0.01" placeholder="Ex. 700" defaultValue={(state?.values?.corrected as string) ?? ""} />
              </FieldBox>
            </>
          ) : (
            <>
              <fieldset className="form-field wide fin-radios">
                <legend>Décision demandée *</legend>
                <label className={decision === "refund" ? "is-on" : ""}>
                  <input type="radio" name="decision" value="refund" checked={decision === "refund"} onChange={() => { setDecision("refund"); if (refund === "0") setRefund(String(item.amount)); }} />
                  <span><strong>Rembourser tout ou partie</strong><small>Le montant peut être inférieur au versement initial.</small></span>
                </label>
                <label className={decision === "retain" ? "is-on" : ""}>
                  <input type="radio" name="decision" value="retain" checked={decision === "retain"} onChange={() => { setDecision("retain"); setRefund("0"); }} />
                  <span><strong>Conserver le montant</strong><small>Aucun virement de remboursement n’est lancé.</small></span>
                </label>
              </fieldset>
              <FieldBox label="Montant à rembourser (TND) *" htmlFor="d-refund">
                <input id="d-refund" name="refund" type="number" min="0.01" max={item.amount} step="0.01" value={refund} disabled={decision === "retain"} onChange={(event) => setRefund(event.target.value)} />
              </FieldBox>
              <FieldBox label="Montant conservé (calculé)" htmlFor="d-retained"><input id="d-retained" readOnly value={retained === null ? "—" : tnd2(retained)} /></FieldBox>
            </>
          )}
          <FieldBox label={correction ? "Motif de correction *" : "Motif précis *"} htmlFor="d-note" wide>
            <textarea id="d-note" name="note" rows={3} maxLength={550} defaultValue={(state?.values?.note as string) ?? ""}
              placeholder={correction ? "Décrire l’erreur et le document financier à vérifier..." : "Indiquer la raison de la décision et la base applicable au dossier..."} />
          </FieldBox>
          <p className="notice notice-info form-field wide">Cette proposition ne modifie pas le paiement ni le solde tant qu’elle n’est pas approuvée et exécutée.</p>
        </div>
      )}
    </ActionDialog>
  );
}

export function ApproveDialog({ item, returnTo }: { item: CaseView; returnTo: string }) {
  return (
    <ActionDialog label={<><ShieldCheck size={16} aria-hidden="true" />Examiner et approuver</>} buttonClass="button-dark" title="Approuver la décision"
      description={`${item.reference} · Responsable finances`} action={approveCaseAction} footerNote="Une exécution indépendante sera encore nécessaire." submitLabel="Approuver" wide>
      {() => (
        <div className="form-grid">
          <Hidden id={item.id} returnTo={returnTo} />
          <Strip item={item} />
          <div className="form-field wide fin-card"><h5>Décision proposée</h5><DecisionRows item={item} /></div>
          <ConfirmCheck name="confirm" title="J’ai contrôlé le paiement d’origine, le motif et le montant de la décision."
            detail="Cette approbation autorise le traitement ; elle ne constitue pas une preuve de remboursement." />
          <FieldBox label="Note d’approbation (facultatif)" htmlFor="ap-note" wide>
            <textarea id="ap-note" name="note" rows={2} maxLength={500} placeholder="Note interne facultative..." />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}

export function RefuseDialog({ item, returnTo }: { item: CaseView; returnTo: string }) {
  return (
    <ActionDialog label="Refuser la proposition" title="Refuser la proposition" description={`${item.reference} · Validation responsable`} action={refuseCaseAction}
      cancelLabel="Retour" submitLabel={<><X size={16} aria-hidden="true" />Confirmer le refus</>} danger>
      {(state) => (
        <div className="form-grid">
          <Hidden id={item.id} returnTo={returnTo} />
          <p className="notice notice-yellow form-field wide">Le refus n’annule pas le paiement d’origine et ne déclenche aucun remboursement.</p>
          <FieldBox label="Motif du refus *" htmlFor="rf-reason" wide>
            <textarea id="rf-reason" name="reason" rows={3} maxLength={500} placeholder="Précisez pourquoi cette proposition est refusée..." defaultValue={(state?.values?.reason as string) ?? ""} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}

export function ExecuteDialog({ item, returnTo, today }: { item: CaseView; returnTo: string; today: string }) {
  const d = item.decision;
  const kind = d?.kind === "correction" ? "correction" : d?.kind === "retain" || Number(d?.refund) === 0 ? "retain" : "refund";
  const labels = {
    refund: { button: "Enregistrer le remboursement effectué", title: "Constater le remboursement effectué", sub: `${item.reference} · Aucun transfert n’est déclenché depuis cette interface`, submit: "Enregistrer et clôturer" },
    retain: { button: "Constater la retenue", title: "Constater la retenue approuvée", sub: `${item.reference} · Aucun remboursement bancaire`, submit: "Constater et clôturer" },
    correction: { button: "Valider l’ajustement vérifié", title: "Appliquer la correction vérifiée", sub: `${item.reference} · Ajustement sans suppression du paiement initial`, submit: "Appliquer et clôturer" },
  }[kind];
  return (
    <ActionDialog label={<><Check size={16} aria-hidden="true" />{labels.button}</>} buttonClass="button-dark" title={labels.title} description={labels.sub}
      action={executeCaseAction} cancelLabel="Retour" footerNote={kind === "refund" ? "Le paiement original reste inchangé." : undefined}
      submitLabel={<><Check size={16} aria-hidden="true" />{labels.submit}</>} wide>
      {(state) => {
        const value = (key: string, fallback = "") => (state?.values?.[key] as string | undefined) ?? fallback;
        return (
          <div className="form-grid">
            <Hidden id={item.id} returnTo={returnTo} />
            <Strip item={item} />
            {kind === "refund" && (
              <>
                <p className={`notice ${item.collector === "Propriétaire" ? "notice-info" : "notice-yellow"} form-field wide`}>
                  <span><b>Payeur effectif : {item.collector}.</b> Enregistrer la preuve du virement réellement effectué par la partie qui détient les fonds.</span>
                </p>
                <FieldBox label="Montant approuvé" htmlFor="e-approved"><input id="e-approved" readOnly value={tnd2(d?.refund)} /></FieldBox>
                <FieldBox label="Montant effectivement remboursé (TND) *" htmlFor="e-amount">
                  <input id="e-amount" name="amount" type="number" step="0.01" min="0" defaultValue={value("amount", String(d?.refund ?? ""))} />
                </FieldBox>
                <FieldBox label="Date réelle du transfert *" htmlFor="e-date"><input id="e-date" name="date" type="date" max={today} defaultValue={value("date", today)} /></FieldBox>
                <FieldBox label="Méthode *" htmlFor="e-method">
                  <Select id="e-method" name="method" defaultValue={value("method")}>
                    <option value="">Sélectionner</option>
                    {REFUND_METHODS.map((method) => <option key={method} value={method}>{method}</option>)}
                  </Select>
                </FieldBox>
                <FieldBox label="Référence du transfert vérifiée *" htmlFor="e-ref" wide>
                  <input id="e-ref" name="reference" maxLength={65} placeholder="Référence bancaire du remboursement" defaultValue={value("reference")} />
                </FieldBox>
                <ConfirmCheck name="confirm" title="J’ai vérifié l’exécution réelle du remboursement et sa référence."
                  detail="Ne pas clôturer sur la base d’une simple intention de virement ou d’une capture non vérifiée." />
              </>
            )}
            {kind === "retain" && (
              <>
                <div className="form-field wide fin-card"><h5>Décision approuvée</h5><DecisionRows item={item} /></div>
                <ConfirmCheck name="confirm" title="Je confirme qu’aucun remboursement ne doit être exécuté." detail="La somme retenue a été validée par le responsable finances." />
              </>
            )}
            {kind === "correction" && (
              <>
                <div className="form-field wide fin-card"><h5>Montant corrigé approuvé</h5><DecisionRows item={item} /></div>
                <FieldBox label="Source indépendante consultée *" htmlFor="e-source" wide>
                  <Select id="e-source" name="source" defaultValue={value("source")}>
                    <option value="">Sélectionner</option>
                    {CORRECTION_SOURCES.map((source) => <option key={source} value={source}>{source}</option>)}
                  </Select>
                </FieldBox>
                <FieldBox label="Date de vérification *" htmlFor="e-vdate"><input id="e-vdate" name="date" type="date" max={today} defaultValue={value("date", today)} /></FieldBox>
                <FieldBox label="Référence de contrôle *" htmlFor="e-cref">
                  <input id="e-cref" name="reference" maxLength={65} placeholder="Référence de rapprochement / relevé" defaultValue={value("reference")} />
                </FieldBox>
                <ConfirmCheck name="confirm" title="Le montant corrigé a été vérifié dans la source sélectionnée."
                  detail="Une écriture d’ajustement sera ajoutée ; le paiement d’origine restera consultable." />
              </>
            )}
          </div>
        );
      }}
    </ActionDialog>
  );
}

export function OriginPaymentDialog({ item }: { item: CaseView }) {
  const rows: [string, string, boolean?][] = [
    ["Étudiant", item.student], ["Destinataire du paiement", item.collector], ["Référence vérifiée", item.bankRef ?? "—"],
    ["Date de réception", item.date ?? "—"], ["Méthode", item.method ?? "—", true],
  ];
  return (
    <InfoDialog label={<><Receipt size={16} aria-hidden="true" />Paiement d’origine</>} title="Paiement d’origine" description={`Consultation · ${item.paymentRef}`} wide>
      <div className="fin-context">
        <div><small>Référence du paiement</small><strong>{item.paymentRef} · {item.booking}</strong></div>
        <div><small>Montant reçu</small><strong>{tnd2(item.amount)}</strong></div>
      </div>
      <dl className="fin-grid-list">
        {rows.map(([label, value, wide]) => <div key={label} className={wide ? "wide" : ""}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <p className="notice notice-info"><Lock size={15} aria-hidden="true" />L’enregistrement original est en lecture seule. Les ajustements sont conservés séparément.</p>
    </InfoDialog>
  );
}
