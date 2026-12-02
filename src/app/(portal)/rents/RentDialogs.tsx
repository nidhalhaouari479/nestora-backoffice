"use client";

import { Check, Mail, Plus } from "lucide-react";
import { ActionDialog, ConfirmCheck, FieldBox } from "@/components/admin/ActionDialog";
import { Select } from "@/components/admin/Select";
import { RENT_SOURCES_NESTORA, RENT_SOURCES_OWNER, day2, tnd } from "@/lib/finance-shared";
import { generateMonthAction, logReminderAction, recordRentPaymentAction, verifyDeclarationAction } from "./actions";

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
              <p className="notice notice-info form-field wide">Cette somme a été encaissée directement par le propriétaire. Elle sera enregistrée comme <b>déclarée payée</b>, jamais comme reçue par Nestora.</p>
            )}
            {nestora
              ? <ConfirmCheck name="confirm" title="J'ai vérifié la réception réelle des fonds." detail="Le justificatif est vérifiable auprès de la source choisie." />
              : <ConfirmCheck name="confirm" title="Je confirme que le propriétaire a déclaré ce paiement." detail="Cette action ne vaut pas vérification d'un encaissement Nestora." />}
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
