'use client'

import { useId, useState, type FormEvent } from 'react'
import { PatientDeviceObservationHistory, patientDeviceHistoryCopy, type PatientDeviceObservationAccess } from './PatientDeviceObservationHistory.js'
import { PatientDeviceObservationSources } from './PatientDeviceObservationSources.js'

export type PatientDeviceOption = Readonly<{ reference: string; label: string }>
export type PatientDeviceAssignment = PatientDeviceOption & Readonly<{ id: string }>
export type PatientDeviceAssociationCopy = Readonly<{
  title: string
  subtitle?: string
  description?: string
  associatedDevices: string
  noAssociatedDevices: string
  selectDevice: string
  chooseDevice: string
  noAvailableDevices: string
  associateDevice: string
  disassociateDevice(label: string): string
  loading: string
}>

export type PatientDeviceAssociationPanelProps = Readonly<{
  subjectKey: string
  available: readonly PatientDeviceOption[]
  associated: readonly PatientDeviceAssignment[]
  copy: PatientDeviceAssociationCopy
  loading?: boolean
  busy?: boolean
  error?: string
  observationAccess?: PatientDeviceObservationAccess
  onAssociate?(deviceReference: string): void
  onDisassociate?(assignment: PatientDeviceAssignment): void
}>

/** Personal and Professional supply the same authorized device state and actions. */
export function PatientDeviceAssociationPanel({
  subjectKey, available, associated, copy, loading, busy, error, observationAccess, onAssociate, onDisassociate,
}: PatientDeviceAssociationPanelProps) {
  const title = useId()
  const subtitle = useId()
  const description = useId()
  const select = useId()
  const history = useId()
  const [selection, setSelection] = useState<{ subjectKey: string; device: PatientDeviceOption }>()
  const selectedDevice = selection?.subjectKey === subjectKey ? selection.device : undefined
  const readingCopy = observationAccess && patientDeviceHistoryCopy(observationAccess.locale)
  const disabled = Boolean(loading || busy)

  function associate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (disabled || !onAssociate) return
    const reference = new FormData(event.currentTarget).get('device')
    if (typeof reference === 'string' && available.some(device => device.reference === reference)) {
      onAssociate(reference)
    }
  }

  return <details className="uhcp-patient-devices">
    <summary aria-labelledby={title} aria-describedby={copy.subtitle ? subtitle : undefined}>
      <span id={title}>{copy.title}</span>
      {copy.subtitle ? <span id={subtitle} className="uhcp-patient-devices-subtitle muted">{copy.subtitle}</span> : null}
    </summary>
    <section aria-labelledby={title} aria-describedby={copy.description ? description : undefined} aria-busy={disabled}>
      {copy.description ? <p id={description}>{copy.description}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      {loading ? <p role="status">{copy.loading}</p> : null}
      {associated.length > 0 ? <ul aria-label={copy.associatedDevices}>
        {associated.map(assignment => <li key={assignment.id}>
          <span>{assignment.label}</span>
          {readingCopy ? <button type="button" aria-expanded={selectedDevice?.reference === assignment.reference}
            aria-controls={selectedDevice?.reference === assignment.reference ? history : undefined}
            onClick={() => setSelection(selectedDevice?.reference === assignment.reference ? undefined : { subjectKey, device: assignment })}>
            {readingCopy.open(assignment.label)}
          </button> : null}
          {onDisassociate ? <button type="button" className="uhcp-patient-devices-remove"
            disabled={disabled} onClick={() => onDisassociate(assignment)}>
            {copy.disassociateDevice(assignment.label)}
          </button> : null}
        </li>)}
      </ul> : !loading && !error ? <p>{copy.noAssociatedDevices}</p> : null}
      {observationAccess?.readSources && <PatientDeviceObservationSources key={`reading-sources:${subjectKey}`} associated={associated}
        locale={observationAccess.locale} read={observationAccess.readSources} selectedDevice={selectedDevice?.reference}
        onSelect={device => setSelection({ subjectKey, device })} />}
      {observationAccess && selectedDevice && <PatientDeviceObservationHistory
        key={`${subjectKey}:${selectedDevice.reference}`} id={history} reference={selectedDevice.reference} label={selectedDevice.label}
        {...observationAccess} onClose={() => setSelection(undefined)} />}
      {onAssociate && available.length > 0 ? <form key={subjectKey} onSubmit={associate}>
        <label htmlFor={select}>{copy.selectDevice}</label>
        <select id={select} name="device" defaultValue="" required disabled={disabled}>
          <option value="" disabled>{copy.chooseDevice}</option>
          {available.map(device => <option key={device.reference} value={device.reference}>{device.label}</option>)}
        </select>
        <button type="submit" className="uhcp-patient-devices-add" disabled={disabled}>{copy.associateDevice}</button>
      </form> : onAssociate && !loading && !error ? <p>{copy.noAvailableDevices}</p> : null}
    </section>
  </details>
}
