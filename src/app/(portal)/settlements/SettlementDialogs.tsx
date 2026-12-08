"use client";

import { CalendarDays, Check } from "lucide-react";
import { ActionDialog, ConfirmCheck, FieldBox } from "@/components/admin/ActionDialog";
import { Select } from "@/components/admin/Select";
import { SETTLEMENT_METHODS, tnd } from "@/lib/finance-shared";
import { cancelScheduleAction, disputeAction, recordSettlementAction, schedulePayoutAction, setSettlementDueAction } from "./actions";

type Base = { id: string; landlord: string; leaseRef: string; month: string; code: string; balance: number; returnTo: string };

function Summary({ label, base }: { label: string; base: Base }) {
  return (
    <div className="form-field wide">
      <div className="fin-summary"><div><strong>{label}</strong><small>{base.month} · {base.code}</small></div><b>{tnd(base.balance)}</b></div>
    </div>
  );
}

function Hidden({ base }: { base: Base }) {
  return <><input type="hidden" name="id" value={base.id} /><input type="hidden" name="return_to" value={base.returnTo} /></>;
}

export function ScheduleDialog({ base, today, disabled }: { base: Base; today: string; disabled: boolean }) {
  return (
    <ActionDialog label={<><CalendarDays size={16} aria-hidden="true" />Programmer</>} disabled={disabled} buttonTitle={disabled ? "Déjà programmé" : undefined}
      title="Programmer le versement" description={`${base.landlord} · ${base.leaseRef}`} action={schedulePayoutAction} submitLabel="Enregistrer la programmation">
      {(state) => (
        <div className="form-grid">
          <Hidden base={base} />
          <Summary label="Versement à programmer" base={base} />
          <FieldBox label="Date prévue du versement *" htmlFor="s-date" wide hint="La programmation ne signifie pas que l'argent a été transféré.">
            <input id="s-date" name="date" type="date" min={today} defaultValue={(state?.values?.date as string) ?? today} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}

export function CancelScheduleDialog({ base }: { base: Base }) {
  return (
    <ActionDialog label="Annuler la programmation" title="Annuler la programmation" description={`${base.landlord} · ${base.leaseRef}`}
      action={cancelScheduleAction} submitLabel="Annuler la programmation" cancelLabel="Retour" danger>
      {() => (
        <div className="form-grid">
          <Hidden base={base} />
          <p className="notice notice-yellow form-field wide">Annuler la programmation de ce reversement ? Le solde restera à régler.</p>
        </div>
      )}
    </ActionDialog>
  );
}

export function RecordSettlementDialog({ base, nestora, today }: { base: Base; nestora: boolean; today: string }) {
  return (
    <ActionDialog label={<><Check size={16} aria-hidden="true" />{nestora ? "Enregistrer versement" : "Enregistrer commission reçue"}</>} buttonClass="button-dark"
      title={nestora ? "Enregistrer le reversement" : "Enregistrer la commission reçue"} description={`${base.landlord} · ${base.leaseRef}`}
      action={recordSettlementAction} submitLabel="Enregistrer le mouvement" wide>
      {(state) => {
        const value = (key: string, fallback = "") => (state?.values?.[key] as string | undefined) ?? fallback;
        return (
          <div className="form-grid">
            <Hidden base={base} />
            <Summary label={nestora ? "Somme à verser au propriétaire" : "Commission à recevoir par AlmaDwell"} base={base} />
            <FieldBox label={nestora ? "Montant réellement versé (TND) *" : "Montant réellement encaissé (TND) *"} htmlFor="t-amount">
              <input id="t-amount" name="amount" type="number" min="0.01" step="0.01" max={base.balance} defaultValue={value("amount", String(base.balance))} />
            </FieldBox>
            <FieldBox label="Date du mouvement *" htmlFor="t-date">
              <input id="t-date" name="paid_on" type="date" max={today} defaultValue={value("paid_on", today)} />
            </FieldBox>
            <FieldBox label="Mode de règlement *" htmlFor="t-method">
              <Select id="t-method" name="method" defaultValue={value("method")}>
                <option value="">Sélectionner...</option>
                {SETTLEMENT_METHODS.map((method) => <option key={method} value={method}>{method}</option>)}
              </Select>
            </FieldBox>
            <FieldBox label="Référence du mouvement *" htmlFor="t-ref">
              <input id="t-ref" name="reference" maxLength={50} placeholder="Ex. BIAT-20261120-2048" defaultValue={value("reference")} />
            </FieldBox>
            <ConfirmCheck name="confirm" title={nestora
              ? "Le transfert au propriétaire est effectivement réalisé et sa preuve a été contrôlée."
              : "L’encaissement de la commission par AlmaDwell a été vérifié sur une source indépendante."} />
          </div>
        );
      }}
    </ActionDialog>
  );
}

export function DisputeDialog({ base, disputed }: { base: Base; disputed: boolean }) {
  return (
    <ActionDialog label={disputed ? "Résoudre le litige" : "Contester"} title={disputed ? "Résoudre le litige" : "Contester l’écriture"} description={`${base.landlord} · ${base.leaseRef}`}
      action={disputeAction} submitLabel={disputed ? "Résoudre le litige" : "Contester"} danger={!disputed}>
      {(state) => (
        <div className="form-grid">
          <Hidden base={base} />
          {!disputed && <p className="notice notice-yellow form-field wide">Une écriture contestée ne peut plus être programmée ni réglée tant que le litige n’est pas résolu.</p>}
          <FieldBox label="Motif à consigner *" htmlFor="c-note" wide>
            <textarea id="c-note" name="note" rows={3} maxLength={600} defaultValue={(state?.values?.note as string) ?? ""} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}

export function SettlementDueForm({ base, value }: { base: Base; value: string | null }) {
  return (
    <ActionDialog label={<>Échéance contractuelle du règlement · <b>{value ?? "non renseignée"}</b></>} buttonClass="text-button" title="Échéance contractuelle du règlement"
      description={`${base.landlord} · ${base.leaseRef}`} action={setSettlementDueAction} submitLabel="Enregistrer">
      {() => (
        <div className="form-grid">
          <Hidden base={base} />
          <FieldBox label="Date limite du règlement" htmlFor="due-date" wide hint="Une date passée fait apparaître la ligne « En retard ». Laisser vide pour la retirer.">
            <input id="due-date" name="date" type="date" defaultValue={value ?? ""} />
          </FieldBox>
        </div>
      )}
    </ActionDialog>
  );
}
