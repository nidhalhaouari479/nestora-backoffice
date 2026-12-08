"use client";

import { Check, Mail, Plus } from "lucide-react";
import { ActionDialog, ConfirmCheck, FieldBox } from "@/components/admin/ActionDialog";
import { Select } from "@/components/admin/Select";
import { RENT_SOURCES_NESTORA, RENT_SOURCES_OWNER, STUDENT_RENT_SOURCES_NESTORA, STUDENT_RENT_SOURCES_OWNER, day2, tnd } from "@/lib/finance-shared";
import {
  collectorDeclarationAction, decideStudentDelayAction, generateMonthAction, logReminderAction, openNextMonthAction, recordRentPaymentAction,
  requestStudentCorrectionAction, validateStudentPaymentAction, verifyDeclarationAction,
} from "./actions";

export type GenerateItem = { leaseRef: string; student: string; mode: string; due: string; rent: number };

export function GenerateMonthDialog({ month, monthLabel, items, existing, returnTo }: {
  month: string; monthLabel: string; items: GenerateItem[]; existing: number; returnTo: string;
}) {
  const total = items.reduce((sum, item) => sum + item.rent, 0);
  const n = items.length;
  return (
    <ActionDialog label={<><Plus size={16} aria-hidden="true" />Générer le mois</>} buttonClass="button-dark" title="Générer le mois"
      description={`Création des échéances · ${monthLabel}`} action={generateMonthAction} cancelLabel="Fermer" submitDisabled={n === 0}
      submitLabel={<><Check size={16} aria-hidden="true" />Générer {n} échéance{n > 1 ? "s" : ""}</>} wide>
      {() => (
        <div className="form-grid">
          <input type="hidden" name="month" value={month} />
          <input type="hidden" name="return_to" value={returnTo} />
          <div className="form-field wide">
            <div className="fin-summary">
              <div><strong>{n} nouvelle{n > 1 ? "s" : ""} échéance{n > 1 ? "s" : ""}</strong><small>{existing} déjà existante{existing > 1 ? "s" : ""} ignorée{existing > 1 ? "s" : ""}</small></div>
              <b>{tnd(total)}</b>
            </div>
          </div>
          {n > 0 ? (
            <ul className="fin-preview form-field wide">
              {items.map((item) => (
                <li key={item.leaseRef}>
                  <span className="dot-teal" aria-hidden="true" />
                  <div><strong>{item.student}</strong><small>{item.leaseRef} · {item.mode} · {day2(item.due)}</small></div>
                  <b>{tnd(item.rent)}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="notice notice-info form-field wide">Tous les contrats actifs pour cette période ont déjà leur relevé. Générer à nouveau ne créera aucun doublon.</p>
          )}
          <p className="notice notice-info form-field wide">Une seule échéance par contrat actif et par mois. Aucun paiement n&apos;est ajouté ni confirmé lors de cette opération.</p>
        </div>
      )}
    </ActionDialog>
  );
}

export function RecordRentDialog({ id, code, student, month, leaseRef, remaining, nestora, today, returnTo }: {
  id: string; code: string; student: string; month: string; leaseRef: string; remaining: number; nestora: boolean; today: string; returnTo: string;
}) {
  const sources = nestora ? RENT_SOURCES_NESTORA : RENT_SOURCES_OWNER;
  return (
    <ActionDialog label={<><Plus size={16} aria-hidden="true" />{nestora ? "Enregistrer un encaissement vérifié" : "Enregistrer un paiement déclaré"}</>}
      buttonClass="button-dark full-width" disabled={remaining <= 0}
      title={nestora ? "Enregistrer un encaissement vérifié" : "Enregistrer une déclaration propriétaire"} description={`${code} · ${student}`}
      action={recordRentPaymentAction} submitLabel={<><Check size={16} aria-hidden="true" />Enregistrer le paiement</>} wide>
      {(state) => {
        const value = (key: string, fallback = "") => (state?.values?.[key] as string | undefined) ?? fallback;
        return (
          <div className="form-grid">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="return_to" value={returnTo} />
            <div className="form-field wide">
              <div className="fin-summary">
                <div><strong>{student} · {month}</strong><small>Reste dû sur {leaseRef}</small></div>
                <b>{tnd(remaining)}</b>
              </div>
            </div>
            <FieldBox label="Montant du paiement (TND) *" htmlFor="r-amount">
              <input id="r-amount" name="amount" type="number" min="0.01" step="0.01" max={remaining} defaultValue={value("amount", String(remaining))} />
            </FieldBox>
            <FieldBox label="Date du paiement *" htmlFor="r-date">
              <input id="r-date" name="paid_on" type="date" max={today} defaultValue={value("paid_on", today)} />
            </FieldBox>
            <FieldBox label="Référence unique du paiement *" htmlFor="r-ref" wide>
              <input id="r-ref" name="reference" maxLength={70} placeholder="Ex. BIAT-20261120-001 ou référence du propriétaire" defaultValue={value("reference")} />
            </FieldBox>
            <FieldBox label="Justificatif du loyer (facultatif)" htmlFor="r-file" wide hint="PDF, PNG ou JPG · 10 Mo max.">
              <input id="r-file" name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" />
            </FieldBox>
            <FieldBox label={nestora ? "Source de vérification indépendante *" : "Source de la déclaration *"} htmlFor="r-source" wide>
              <Select id="r-source" name="source" defaultValue={value("source")}>
                <option value="">Sélectionner</option>
                {sources.map((source) => <option key={source} value={source}>{source}</option>)}
              </Select>
            </FieldBox>
            {nestora ? (
              <p className="notice notice-yellow form-field wide">Ne pas enregistrer un encaissement sur la seule base d&apos;une capture ou d&apos;une promesse du paiement. Utiliser une transaction réellement vérifiée.</p>
            ) : (
              <p className="notice notice-info form-field wide">Cette somme a été encaissée directement par le propriétaire. Elle sera enregistrée comme <b>déclarée payée</b>, jamais comme reçue par AlmaDwell.</p>
            )}
            {nestora
              ? <ConfirmCheck name="confirm" title="J'ai vérifié la réception réelle des fonds." detail="Le justificatif est vérifiable auprès de la source choisie." />
              : <ConfirmCheck name="confirm" title="Je confirme que le propriétaire a déclaré ce paiement." detail="Cette action ne vaut pas vérification d'un encaissement AlmaDwell." />}
          </div>
        );
      }}
    </ActionDialog>
  );
}

export function VerifyDeclarationDialog({ paymentId, reference, returnTo }: { paymentId: string; reference: string; returnTo: string }) {
  return (
    <ActionDialog label={`Vérifier la déclaration · ${reference}`} buttonClass="button-outline full-width" title="Valider la réception par le propriétaire" description={reference}
      action={verifyDeclarationAction} submitLabel="Confirmer le contrôle">
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="payment_id" value={paymentId} />
          <input type="hidden" name="return_to" value={returnTo} />
          <FieldBox label="Référence indépendante du relevé ou du reçu signé" htmlFor="d-ref" wide>
            <input id="d-ref" name="verification_reference" maxLength={70} defaultValue={(state?.values?.verification_reference as string) ?? ""} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}

export function ReminderDialog({ id, code, student, email, month, remaining, due, returnTo }: {
  id: string; code: string; student: string; email: string | null; month: string; remaining: number; due: string; returnTo: string;
}) {
  const message = `Bonjour ${student}, votre loyer de ${month} présente un solde de ${tnd(remaining)}, échéance du ${due}. Merci de confirmer votre règlement.`;
  const mailto = `mailto:${email ?? ""}?subject=${encodeURIComponent(`Relance loyer ${month}`)}&body=${encodeURIComponent(message)}`;
  return (
    <ActionDialog label="Préparer une relance" title="Relance de loyer" description={code} action={logReminderAction} submitLabel="Consigner la relance envoyée">
      {() => (
        <div className="form-grid">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="return_to" value={returnTo} />
          <p className="fin-message form-field wide">{message}</p>
          <div className="form-field wide">
            <a href={mailto} className="button-outline"><Mail size={15} aria-hidden="true" />Ouvrir le courriel</a>
            <p className="field-hint">{email ? `Destinataire : ${email}. ` : "Adresse e-mail de l’étudiant inconnue. "}Confirmez après envoi depuis votre messagerie.</p>
          </div>
        </div>
      )}
    </ActionDialog>
  );
}

// ---------------------------------------------------------------------------
// Démarches des étudiants (Mon loyer)
// ---------------------------------------------------------------------------
export function ValidateStudentPaymentDialog({ submissionId, reference, amount, paidOn, method, nestora, returnTo }: {
  submissionId: string; reference: string; amount: number; paidOn: string | null; method: "bank" | "cash"; nestora: boolean; returnTo: string;
}) {
  const sources = nestora ? STUDENT_RENT_SOURCES_NESTORA : STUDENT_RENT_SOURCES_OWNER;
  return (
    <ActionDialog label={<><Check size={16} aria-hidden="true" />Valider le paiement transmis</>} buttonClass="button-dark full-width"
      title="Valider le paiement transmis" description={`${reference} · ${method === "cash" ? "Espèces" : "Virement"} · ${tnd(amount)}`}
      action={validateStudentPaymentAction} submitLabel={<><Check size={16} aria-hidden="true" />Valider le paiement</>} wide>
      {(state) => {
        const value = (key: string, fallback = "") => (state?.values?.[key] as string | undefined) ?? fallback;
        return (
          <div className="form-grid">
            <input type="hidden" name="submission_id" value={submissionId} />
            <input type="hidden" name="return_to" value={returnTo} />
            <div className="form-field wide">
              <div className="fin-summary">
                <div><strong>Déclaré par l’étudiant</strong><small>{method === "cash" ? "Reçu espèces" : "Justificatif de virement"} · payé le {day2(paidOn)}</small></div>
                <b>{tnd(amount)}</b>
              </div>
            </div>
            <FieldBox label="Référence de la transaction ou du reçu *" htmlFor="sv-ref" wide>
              <input id="sv-ref" name="reference" maxLength={70} placeholder="Ex. BIAT-20261204-014 ou n° du reçu signé" defaultValue={value("reference")} />
            </FieldBox>
            <FieldBox label={nestora ? "Source de vérification indépendante *" : "Confirmation du propriétaire *"} htmlFor="sv-source" wide>
              <Select id="sv-source" name="source" defaultValue={value("source")}>
                <option value="">Sélectionner</option>
                {sources.map((source) => <option key={source} value={source}>{source}</option>)}
              </Select>
            </FieldBox>
            {nestora ? (
              <p className="notice notice-yellow form-field wide">Le justificatif de l’étudiant ne suffit pas : vérifier la réception réelle des fonds (relevé AlmaDwell ou journal de caisse) avant de valider.</p>
            ) : (
              <p className="notice notice-info form-field wide">Loyer collecté par le propriétaire autorisé : le paiement sera enregistré comme <b>déclaré payé</b> après sa confirmation, jamais comme reçu par AlmaDwell.</p>
            )}
            <ConfirmCheck name="confirm" title="J'ai contrôlé ce paiement auprès de la source choisie." detail="L’étudiant sera notifié que son paiement est confirmé." />
          </div>
        );
      }}
    </ActionDialog>
  );
}

export function StudentCorrectionDialog({ submissionId, reference, returnTo }: { submissionId: string; reference: string; returnTo: string }) {
  return (
    <ActionDialog label="Demander une correction" buttonClass="button-outline full-width" title="Demander une correction" description={reference}
      action={requestStudentCorrectionAction} submitLabel="Envoyer la demande à l’étudiant">
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="submission_id" value={submissionId} />
          <input type="hidden" name="return_to" value={returnTo} />
          <FieldBox label="Ce que l’étudiant doit corriger *" htmlFor="sc-note" wide hint="Ce message est envoyé à l’étudiant en notification.">
            <textarea id="sc-note" name="note" rows={3} maxLength={600} placeholder="Ex. Le justificatif transmis n’est pas suffisamment lisible." defaultValue={(state?.values?.note as string) ?? ""} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}

export function CollectorDeclarationDialog({ id, code, student, nestora, returnTo }: { id: string; code: string; student: string; nestora: boolean; returnTo: string }) {
  return (
    <ActionDialog label="Déclaration du collecteur (non validante)" buttonClass="button-outline full-width" title="Déclaration du collecteur"
      description={`${code} · ${student}`} action={collectorDeclarationAction} submitLabel="Enregistrer la déclaration">
      {(state) => {
        const value = (key: string, fallback = "") => (state?.values?.[key] as string | undefined) ?? fallback;
        return (
          <div className="form-grid">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="return_to" value={returnTo} />
            <FieldBox label="Collecteur *" htmlFor="cd-collector" wide>
              <input id="cd-collector" name="collector" maxLength={120} defaultValue={value("collector", nestora ? "Agent AlmaDwell" : "Propriétaire autorisé")} />
            </FieldBox>
            <FieldBox label="Note (facultatif)" htmlFor="cd-note" wide>
              <textarea id="cd-note" name="note" rows={2} maxLength={600} defaultValue={value("note")} />
            </FieldBox>
            <p className="notice notice-info form-field wide">La remise déclarée par le collecteur <b>ne confirme pas le paiement</b> : aucun montant n’est enregistré. Le loyer reste à valider.</p>
            <ConfirmCheck name="confirm" title="Je comprends que cette déclaration n’est pas une validation." detail="L’étudiant est informé que la validation AlmaDwell reste à venir." />
          </div>
        );
      }}
    </ActionDialog>
  );
}

export function DelayDecisionDialog({ delayId, decision, requested, original, returnTo }: {
  delayId: string; decision: "approved" | "rejected"; requested: string | null; original: string; returnTo: string;
}) {
  const approve = decision === "approved";
  return (
    <ActionDialog label={approve ? "Accorder le délai demandé" : "Refuser le délai demandé"} buttonClass={approve ? "button-dark full-width" : "button-outline full-width"}
      title={approve ? "Accorder le délai demandé" : "Refuser le délai demandé"} description={`Échéance ${day2(original)} → ${day2(requested)}`}
      action={decideStudentDelayAction} submitLabel={approve ? "Accorder le délai" : "Refuser le délai"} danger={!approve}>
      {(state) => (
        <div className="form-grid">
          <input type="hidden" name="delay_id" value={delayId} />
          <input type="hidden" name="decision" value={decision} />
          <input type="hidden" name="return_to" value={returnTo} />
          <FieldBox label={approve ? "Note (facultatif)" : "Motif du refus communiqué à l’étudiant *"} htmlFor="dd-note" wide>
            <textarea id="dd-note" name="note" rows={2} maxLength={600} defaultValue={(state?.values?.note as string) ?? ""} />
          </FieldBox>
          <p className="notice notice-info form-field wide">{approve
            ? `La nouvelle échéance (${day2(requested)}) s’applique à ce mois. L’étudiant est notifié.`
            : "L’échéance initiale reste applicable. L’étudiant est notifié."}</p>
        </div>
      )}
    </ActionDialog>
  );
}

export function OpenNextMonthDialog({ id, nextLabel, returnTo }: { id: string; nextLabel: string; returnTo: string }) {
  return (
    <ActionDialog label="Passer au mois suivant" buttonClass="button-outline full-width" title="Passer au mois suivant" description={nextLabel}
      action={openNextMonthAction} submitLabel="Ouvrir l’échéance">
      {() => (
        <div className="form-grid">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="return_to" value={returnTo} />
          <p className="notice notice-info form-field wide">Le loyer de ce mois est validé. L’échéance de {nextLabel.toLowerCase()} est créée pour ce contrat (sans doublon) et l’étudiant en est informé.</p>
        </div>
      )}
    </ActionDialog>
  );
}
