"use client";

import { type FormEvent, type ReactNode, startTransition, useActionState, useEffect, useRef, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import type { ActionState } from "@/lib/forms";
import { CONDITION_VALUES, EQUIPMENT_VALUES, FLAGGED, REMARK_LIMITS, type ConditionItem, type EquipmentItem, type HouseCheck, type HouseFact, type Remark } from "@/lib/move-in-shared";
import { ActionDialog } from "@/components/landlord/ClientContractDialogs";
import { Select } from "@/components/admin/Select";
import {
  approveStudentContractAction, proposeArrivalAction, requestStudentCorrectionAction, shareContractVersionAction,
  rescheduleAppointmentAction, saveAppointmentAction, saveOnSiteAction, toggleContractReadyAction, uploadDraftContractAction,
} from "./actions";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

// Form submitted by hand: no automatic reset, so typed values and chosen files survive an error.
// The clicked button's name/value (intent) is sent with the data.
function StepForm({ action, leaseId, className, children }: { action: Action; leaseId: string; className?: string; children: (state: ActionState, pending: boolean) => ReactNode }) {
  const [state, dispatch, pending] = useActionState(action, undefined);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state?.error) errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [state]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => dispatch(data));
  }

  return (
    <form onSubmit={submit} className={className} noValidate>
      <input type="hidden" name="lease_id" value={leaseId} />
      {state?.error && <p ref={errorRef} className="notice notice-error form-banner" role="alert">{state.error}</p>}
      {children(state, pending)}
    </form>
  );
}

function Submit({ children, intent, variant = "dark", disabled, pending }: { children: ReactNode; intent?: string; variant?: "dark" | "outline"; disabled?: boolean; pending?: boolean }) {
  return (
    <button type="submit" name={intent ? "intent" : undefined} value={intent} className={variant === "dark" ? "button-dark" : "button-outline"} disabled={disabled || pending}>
      {pending && <Loader2 className="spin" size={16} aria-hidden="true" />}{children}
    </button>
  );
}

function FieldError({ message }: { message?: string }) {
  return message ? <p className="field-error" role="alert">{message}</p> : null;
}

// ---------------------------------------------------------------------------
// 1. Préparation
// ---------------------------------------------------------------------------
export function PreparationForms({ leaseId, ready, hasDraft, locked }: { leaseId: string; ready: boolean; hasDraft: boolean; locked: boolean }) {
  return (
    <>
      <StepForm action={uploadDraftContractAction} leaseId={leaseId} className="step-form">
        {(state, pending) => (
          <div className={`form-field ${state?.fieldErrors?.draft ? "has-error" : ""}`}>
            <label htmlFor="draft">Ajouter / remplacer le PDF de préparation</label>
            <div className="file-row">
              <input id="draft" name="document" type="file" accept="application/pdf" disabled={locked} />
              <Submit variant="outline" disabled={locked} pending={pending}>Envoyer</Submit>
            </div>
            <FieldError message={state?.fieldErrors?.draft} />
            <p className="field-hint">Chaque version est conservée. Le PDF signé est ajouté séparément le jour du rendez-vous.</p>
          </div>
        )}
      </StepForm>
      <StepForm action={toggleContractReadyAction} leaseId={leaseId} className="step-form step-row">
        {(_state, pending) => (
          <>
            <span className={`pill ${ready ? "pill-success" : "pill-warning"}`}>{ready ? "Contrat prêt" : "Préparation incomplète"}</span>
            <Submit variant="outline" disabled={locked || (!ready && !hasDraft)} pending={pending}>{ready ? "Marquer à corriger" : "Marquer prêt"}</Submit>
          </>
        )}
      </StepForm>
    </>
  );
}

// ---------------------------------------------------------------------------
// 2. Rendez-vous
// ---------------------------------------------------------------------------
export type AppointmentValues = {
  date: string; time: string; staffId: string; place: string; studentAgreed: boolean; landlordAgreed: boolean; paymentVerified: boolean;
};

export function AppointmentForm({ leaseId, values, staff, confirmed, locked, paymentAuto }: {
  leaseId: string; values: AppointmentValues; staff: { id: string; name: string }[]; confirmed: boolean; locked: boolean; paymentAuto: boolean;
}) {
  const frozen = confirmed || locked;
  return (
    <StepForm action={saveAppointmentAction} leaseId={leaseId} className="step-form">
      {(state, pending) => {
        const errors = state?.fieldErrors ?? {};
        return (
          <>
            <div className="form-grid">
              <div className={`form-field ${errors.appointment_date ? "has-error" : ""}`}>
                <label htmlFor="appointment_date">Date du rendez-vous</label>
                <input id="appointment_date" name="appointment_date" type="date" defaultValue={values.date} disabled={frozen} />
                <FieldError message={errors.appointment_date} />
              </div>
              <div className={`form-field ${errors.appointment_time ? "has-error" : ""}`}>
                <label htmlFor="appointment_time">Heure</label>
                <input id="appointment_time" name="appointment_time" type="time" defaultValue={values.time} disabled={frozen} />
                <FieldError message={errors.appointment_time} />
              </div>
              <div className={`form-field ${errors.staff_id ? "has-error" : ""}`}>
                <label htmlFor="staff_id">Responsable</label>
                <Select id="staff_id" name="staff_id" defaultValue={values.staffId} disabled={frozen}>
                  <option value="">Choisir…</option>
                  {staff.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
                </Select>
                <FieldError message={errors.staff_id} />
              </div>
              <div className={`form-field ${errors.place ? "has-error" : ""}`}>
                <label htmlFor="place">Lieu précis de remise</label>
                <input id="place" name="place" defaultValue={values.place} placeholder="Adresse du logement" disabled={frozen} />
                <FieldError message={errors.place} />
              </div>
            </div>
            <div className={`check-stack ${errors.agreements || errors.payment_verified ? "has-error" : ""}`}>
              <label className="check-line"><input type="checkbox" name="student_agreed" defaultChecked={values.studentAgreed} disabled={frozen} />Étudiant : date et heure acceptées</label>
              <label className="check-line"><input type="checkbox" name="landlord_agreed" defaultChecked={values.landlordAgreed} disabled={frozen} />Propriétaire : date et heure acceptées</label>
              {!paymentAuto && (
                <label className="check-line"><input type="checkbox" name="payment_verified" defaultChecked={values.paymentVerified} disabled={frozen} />Réservation et paiement vérifiés (contrat sans paiement vérifié sur la plateforme)</label>
              )}
              <FieldError message={errors.agreements ?? errors.payment_verified} />
            </div>
            {!frozen && (
              <div className="step-actions">
                <Submit variant="outline" intent="save" pending={pending}>Enregistrer</Submit>
                <Submit intent="confirm" pending={pending}>Confirmer le rendez-vous unique</Submit>
              </div>
            )}
            <p className="field-hint">Les conflits de planning du responsable sont vérifiés à la confirmation. Une reprogrammation exige un motif et de nouveaux accords.</p>
          </>
        );
      }}
    </StepForm>
  );
}

export function RescheduleDialog({ leaseId, date, time, confirmed }: { leaseId: string; date: string; time: string; confirmed: boolean }) {
  return (
    <ActionDialog label={confirmed ? "Reprogrammer" : "Modifier la proposition"} buttonClass="button-outline on-dark" title={confirmed ? "Reprogrammer le rendez-vous" : "Modifier la proposition"}
      description="Une seule nouvelle date pour la signature et l’emménagement." action={rescheduleAppointmentAction} submitLabel="Enregistrer la proposition">
      {() => (
        <div className="form-grid">
          <input type="hidden" name="lease_id" value={leaseId} />
          <p className="notice notice-yellow form-field wide">La nouvelle date doit être reconfirmée par l’étudiant et le propriétaire. L’ancienne confirmation reste dans l’historique.</p>
          <div className="form-field"><label htmlFor="new_date">Nouvelle date</label><input id="new_date" name="new_date" type="date" defaultValue={date} required /></div>
          <div className="form-field"><label htmlFor="new_time">Heure</label><input id="new_time" name="new_time" type="time" defaultValue={time} required /></div>
          <div className="form-field wide"><label htmlFor="reason">Motif obligatoire</label><textarea id="reason" name="reason" rows={3} required placeholder="Pourquoi faut-il reprogrammer ?" /></div>
        </div>
      )}
    </ActionDialog>
  );
}

// ---------------------------------------------------------------------------
// 3. Sur place + 4. Clôture
// ---------------------------------------------------------------------------
export type OnSiteValues = {
  studentSigned: boolean; landlordSigned: boolean; condition: ConditionItem[]; equipment: EquipmentItem[]; notes: string;
  studentAck: boolean; staffAck: boolean; keys: number; keysAck: boolean;
  // undefined before migration 202612150002.
  houseChecks?: HouseCheck[]; remarks?: Remark[];
};

export function OnSiteForm({ leaseId, values, disabled, signedName, photoCount, closing, houseFacts, listingId }: {
  leaseId: string; values: OnSiteValues; disabled: boolean; signedName: string | null; photoCount: number; closing: ReactNode;
  houseFacts: HouseFact[]; listingId: string;
}) {
  const [condition, setCondition] = useState(values.condition);
  const [equipment, setEquipment] = useState(values.equipment);
  const [ticked, setTicked] = useState(() => new Set((values.houseChecks ?? []).filter((check) => check.checked).map((check) => check.key)));
  const [remarks, setRemarks] = useState<Remark[]>(values.remarks ?? []);
  const houseAvailable = values.houseChecks !== undefined;
  const toggleFact = (key: string) => setTicked((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const setRow = <T,>(list: T[], index: number, patch: Partial<T>) => list.map((item, i) => (i === index ? { ...item, ...patch } : item));

  return (
    <StepForm action={saveOnSiteAction} leaseId={leaseId} className="step-form">
      {(state, pending) => {
        const errors = state?.fieldErrors ?? {};
        return (
          <>
            <input type="hidden" name="condition_json" value={JSON.stringify(condition)} />
            <input type="hidden" name="equipment_json" value={JSON.stringify(equipment)} />
            <input type="hidden" name="house_checks_json" value={JSON.stringify([...ticked].map((key) => ({ key })))} />
            <input type="hidden" name="remarks_json" value={JSON.stringify(remarks)} />

            <div className="two-cols">
              <div>
                <h4 className="step-subtitle">Signature du contrat</h4>
                <p className="notice notice-info">Document préparé en amont. Le contrat est signé par l’étudiant et le propriétaire lors du rendez-vous d’emménagement.</p>
                <div className="check-stack">
                  <label className="check-line"><input type="checkbox" name="student_signed" defaultChecked={values.studentSigned} disabled={disabled} />Contrat signé par l’étudiant</label>
                  <label className="check-line"><input type="checkbox" name="landlord_signed" defaultChecked={values.landlordSigned} disabled={disabled} />Contrat signé par le propriétaire</label>
                </div>
                <div className={`form-field ${errors.signed_document ? "has-error" : ""}`}>
                  <label htmlFor="signed_document">PDF du contrat signé par les deux parties</label>
                  <input id="signed_document" name="signed_document" type="file" accept="application/pdf" disabled={disabled} />
                  {errors.signed_document ? <FieldError message={errors.signed_document} /> : <p className="field-hint">{signedName ? `✓ ${signedName}` : "Aucun PDF signé enregistré."}</p>}
                </div>
              </div>
              <div>
                <h4 className="step-subtitle">Remise des clés</h4>
                <div className={`form-field ${errors.keys_count ? "has-error" : ""}`}>
                  <label htmlFor="keys_count">Nombre de clés remises</label>
                  <input id="keys_count" name="keys_count" type="number" min={0} max={30} defaultValue={values.keys} disabled={disabled} />
                  <FieldError message={errors.keys_count} />
                </div>
                <div className="check-stack">
                  <label className="check-line"><input type="checkbox" name="keys_ack" defaultChecked={values.keysAck} disabled={disabled} />L’étudiant confirme la réception des clés.</label>
                </div>
                <p className="notice notice-yellow">Le statut « Signé » et la remise des clés sont enregistrés ici, sans créer un autre rendez-vous.</p>
              </div>
            </div>

            <div className="step-subhead">
              <h4 className="step-subtitle">Informations de la maison</h4>
              <span className="muted">{houseFacts.filter((fact) => ticked.has(fact.key)).length}/{houseFacts.length} vérifiées</span>
            </div>
            {!houseAvailable ? (
              <p className="notice notice-yellow">Contrôle des informations indisponible : applique la migration 202612150002_move_in_house_checks.sql.</p>
            ) : houseFacts.length === 0 ? (
              <p className="field-hint">Fiche maison introuvable.</p>
            ) : (
              <>
                <p className="field-hint">Coche chaque information constatée sur place. Pour corriger une information, modifie la <a href={`/properties/${listingId}/fiche`} className="text-link">fiche maison</a>.</p>
                {(["existing", "extra"] as const).map((group) => {
                  const facts = houseFacts.filter((fact) => fact.group === group);
                  return (
                    <div key={group} className="house-fact-group">
                      <h5>{group === "existing" ? "Informations existantes de la maison" : "Informations complémentaires"}</h5>
                      {facts.length === 0 ? <p className="field-hint">Aucune information complémentaire sur la fiche.</p> : (
                        <ul className="house-fact-list">
                          {facts.map((fact) => (
                            <li key={fact.key} className={ticked.has(fact.key) ? "is-checked" : undefined}>
                              <label>
                                <input type="checkbox" checked={ticked.has(fact.key)} disabled={disabled} onChange={() => toggleFact(fact.key)} />
                                <span><small>{fact.label}</small><strong>{fact.value}</strong></span>
                              </label>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </>
            )}

            <div className="step-subhead"><h4 className="step-subtitle">État des lieux du logement</h4><span className="muted">{condition.filter((item) => item.value).length}/{condition.length} contrôles</span></div>
            <div className="table-scroll">
              <table className="data-table compact-table">
                <thead><tr><th>Élément contrôlé</th><th>État constaté</th><th>Observation en cas d’anomalie</th></tr></thead>
                <tbody>
                  {condition.map((item, index) => (
                    <tr key={item.label}>
                      <td><strong>{item.label}</strong></td>
                      <td>
                        <select value={item.value} aria-label={`État : ${item.label}`} disabled={disabled} onChange={(event) => setCondition(setRow(condition, index, { value: event.target.value }))}>
                          <option value="">À contrôler</option>
                          {CONDITION_VALUES.map((value) => <option key={value} value={value}>{value}</option>)}
                        </select>
                      </td>
                      <td><input value={item.note} aria-label={`Observation : ${item.label}`} disabled={disabled} placeholder={item.value === FLAGGED ? "Note obligatoire" : "Note"}
                        onChange={(event) => setCondition(setRow(condition, index, { note: event.target.value }))} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="step-subhead">
              <h4 className="step-subtitle">Inventaire et équipements</h4>
              <button type="button" className="button-outline" disabled={disabled} onClick={() => setEquipment([...equipment, { label: "", qty: 1, condition: "", note: "" }])}>
                <Plus size={15} aria-hidden="true" />Ajouter un élément
              </button>
            </div>
            <p className="field-hint">Vérifier la présence, la quantité et l’état des équipements avant la remise des clés.</p>
            <div className="table-scroll">
              <table className="data-table compact-table">
                <thead><tr><th>Équipement / meuble</th><th>Qté</th><th>État constaté</th><th>Observation</th><th><span className="sr-only">Retirer</span></th></tr></thead>
                <tbody>
                  {equipment.map((item, index) => (
                    <tr key={index}>
                      <td><input value={item.label} aria-label="Nom de l’équipement" disabled={disabled} onChange={(event) => setEquipment(setRow(equipment, index, { label: event.target.value }))} /></td>
                      <td><input type="number" min={1} max={99} className="qty-input" value={item.qty} aria-label="Quantité" disabled={disabled}
                        onChange={(event) => setEquipment(setRow(equipment, index, { qty: Number(event.target.value) }))} /></td>
                      <td>
                        <select value={item.condition} aria-label="État constaté" disabled={disabled} onChange={(event) => setEquipment(setRow(equipment, index, { condition: event.target.value }))}>
                          <option value="">À contrôler</option>
                          {EQUIPMENT_VALUES.map((value) => <option key={value} value={value}>{value}</option>)}
                        </select>
                      </td>
                      <td><input value={item.note} aria-label="Observation" disabled={disabled} placeholder={item.condition === FLAGGED ? "Note obligatoire" : "Note"}
                        onChange={(event) => setEquipment(setRow(equipment, index, { note: event.target.value }))} /></td>
                      <td>
                        <button type="button" className="icon-button" title="Retirer de l’inventaire" aria-label="Retirer de l’inventaire" disabled={disabled || equipment.length <= 1}
                          onClick={() => setEquipment(equipment.filter((_, i) => i !== index))}><Trash2 size={15} aria-hidden="true" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="two-cols">
              <div className={`form-field ${errors.photos ? "has-error" : ""}`}>
                <label htmlFor="photos">Photos d’inspection (facultatif)</label>
                <input id="photos" name="photos" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={disabled} />
                {errors.photos ? <FieldError message={errors.photos} /> : <p className="field-hint">{photoCount ? `${photoCount} photo(s) déjà jointe(s).` : "Aucune photo ajoutée."}</p>}
              </div>
              <div className="form-field">
                <label htmlFor="notes">Observation générale</label>
                <textarea id="notes" name="notes" rows={2} defaultValue={values.notes} placeholder="Remarque complémentaire…" disabled={disabled} />
              </div>
            </div>

            {houseAvailable && (
              <>
                <div className="step-subhead">
                  <h4 className="step-subtitle">Remarques</h4>
                  <button type="button" className="button-outline" disabled={disabled || remarks.length >= REMARK_LIMITS.rows}
                    onClick={() => setRemarks([...remarks, { label: "", value: "" }])}>
                    <Plus size={15} aria-hidden="true" />Ajouter une remarque
                  </button>
                </div>
                <p className="field-hint">Informations libres constatées pendant l’emménagement (ex. : Compteur électrique → 12 450 kWh).</p>
                {remarks.length === 0 ? <p className="field-hint">Aucune remarque.</p> : (
                  <div className={`table-scroll ${errors.remarks ? "has-error" : ""}`}>
                    <table className="data-table compact-table">
                      <thead><tr><th>Titre</th><th>Contenu</th><th><span className="sr-only">Retirer</span></th></tr></thead>
                      <tbody>
                        {remarks.map((item, index) => (
                          <tr key={index}>
                            <td><input value={item.label} maxLength={REMARK_LIMITS.label} aria-label={`Titre de la remarque ${index + 1}`} placeholder="Ex. : Compteur d’eau" disabled={disabled}
                              onChange={(event) => setRemarks(setRow(remarks, index, { label: event.target.value }))} /></td>
                            <td><input value={item.value} maxLength={REMARK_LIMITS.value} aria-label={`Contenu de la remarque ${index + 1}`} placeholder="Ex. : 1 234 m³" disabled={disabled}
                              onChange={(event) => setRemarks(setRow(remarks, index, { value: event.target.value }))} /></td>
                            <td>
                              <button type="button" className="icon-button" title="Retirer la remarque" aria-label={`Retirer la remarque ${index + 1}`} disabled={disabled}
                                onClick={() => setRemarks(remarks.filter((_, i) => i !== index))}><Trash2 size={15} aria-hidden="true" /></button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <FieldError message={errors.remarks} />
              </>
            )}

            <h4 className="step-subtitle">Constat contradictoire</h4>
            <div className="check-stack">
              <label className="check-line"><input type="checkbox" name="student_inspection_ack" defaultChecked={values.studentAck} disabled={disabled} />L’étudiant reconnaît l’état des lieux et l’inventaire constatés.</label>
              <label className="check-line"><input type="checkbox" name="staff_inspection_ack" defaultChecked={values.staffAck} disabled={disabled} />Le responsable confirme que l’inspection a été réalisée conjointement.</label>
            </div>

            {closing}

            {!disabled && (
              <div className="completion-bar">
                <div><strong>Clôturer le rendez-vous unique</strong><p>Les pièces, l’état des lieux, l’inventaire et la remise des clés sont validés dans ce même dossier.</p></div>
                <div className="step-actions">
                  <Submit variant="outline" intent="save" pending={pending}>Enregistrer</Submit>
                  <Submit intent="complete" pending={pending}>Terminer l’emménagement et activer le contrat</Submit>
                </div>
              </div>
            )}
          </>
        );
      }}
    </StepForm>
  );
}

// ---------------------------------------------------------------------------
// Parcours étudiant (app) : version du contrat, validation, correction, date proposée
// ---------------------------------------------------------------------------
export type JourneyValues = {
  draftCount: number; contractVersion: number; decision: "accepted" | "changes" | null; decisionVersion: number | null;
  changeRequest: string | null; approved: boolean; correction: string | null; appointmentDate: string; proposed: boolean;
  arrivalDecision: "accepted" | "rejected" | null; arrivalAlternative: string | null; arrivalNote: string | null; confirmed: boolean;
};

export function StudentJourneyForms({ leaseId, values, locked }: { leaseId: string; values: JourneyValues; locked: boolean }) {
  const pendingApproval = values.decision === "accepted" && values.decisionVersion === values.contractVersion && !values.approved;
  return (
    <div className="journey-forms">
      <div className="step-subhead"><h4 className="step-subtitle">Contrat dans l’app</h4></div>
      <div className="step-actions">
        <StepForm action={shareContractVersionAction} leaseId={leaseId} className="step-form">
          {(_state, pending) => (
            <Submit variant="outline" disabled={locked || values.draftCount === 0 || (values.draftCount === values.contractVersion && !values.correction)} pending={pending}>
              {values.contractVersion > 0 && values.draftCount > values.contractVersion ? `Mettre la version ${values.draftCount} à disposition` : "Mettre le contrat à disposition de l’étudiant"}
            </Submit>
          )}
        </StepForm>
        <StepForm action={approveStudentContractAction} leaseId={leaseId} className="step-form">
          {(_state, pending) => <Submit disabled={locked || !pendingApproval} pending={pending}>Valider le contrat · ouvrir le solde</Submit>}
        </StepForm>
      </div>
      {values.decision === "changes" && values.changeRequest && (
        <p className="notice notice-warning">Modifications demandées par l’étudiant (v{values.decisionVersion}) : {values.changeRequest}</p>
      )}
      {!values.approved && (
        <StepForm action={requestStudentCorrectionAction} leaseId={leaseId} className="step-form">
          {(state, pending) => (
            <div className={`form-field ${state?.fieldErrors?.message ? "has-error" : ""}`}>
              <label htmlFor={`correction-${leaseId}`}>Demander une correction à l’étudiant</label>
              <textarea id={`correction-${leaseId}`} name="message" rows={2} maxLength={1000} disabled={locked}
                defaultValue={typeof state?.values?.message === "string" ? state.values.message : ""} placeholder="Ex. Pièce d’identité du garant à transmettre" />
              <FieldError message={state?.fieldErrors?.message} />
              <div className="step-actions"><Submit variant="outline" disabled={locked} pending={pending}>Envoyer la demande</Submit></div>
            </div>
          )}
        </StepForm>
      )}

      <div className="step-subhead"><h4 className="step-subtitle">Date d’arrivée proposée</h4></div>
      {values.proposed && values.arrivalDecision === "accepted" && <p className="notice notice-teal">L’étudiant a accepté la date proposée. Confirme le rendez-vous unique ci-dessous.</p>}
      {values.proposed && values.arrivalDecision === "rejected" && (
        <p className="notice notice-warning">L’étudiant a refusé la date{values.arrivalAlternative ? ` · date souhaitée : ${values.arrivalAlternative}` : ""}{values.arrivalNote ? ` · « ${values.arrivalNote} »` : ""}. Propose une nouvelle date.</p>
      )}
      {values.proposed && !values.arrivalDecision && !values.confirmed && <p className="field-hint">Date proposée · réponse de l’étudiant attendue dans l’app.</p>}
      {!values.confirmed && (
        <StepForm action={proposeArrivalAction} leaseId={leaseId} className="step-form step-row">
          {(state, pending) => (
            <>
              <div className={`form-field ${state?.fieldErrors?.proposal_date ? "has-error" : ""}`}>
                <label htmlFor={`proposal-${leaseId}`}>Date à proposer</label>
                <input id={`proposal-${leaseId}`} name="proposal_date" type="date" defaultValue={values.arrivalAlternative ?? values.appointmentDate} disabled={locked} />
                <FieldError message={state?.fieldErrors?.proposal_date} />
              </div>
              <Submit variant="outline" disabled={locked} pending={pending}>{values.proposed ? "Proposer une nouvelle date" : "Proposer la date à l’étudiant"}</Submit>
            </>
          )}
        </StepForm>
      )}
    </div>
  );
}
