'use client'

import { useId, useRef, useState } from 'react'
import { CredentialQrCapture } from 'antifraud-portal-components-react'

export type PostQuantumClinicalResult = Readonly<{
  document: Record<string, unknown>
  vaccinations: readonly Readonly<{
    date: string
    status: string
    system: string
    code: string
    label: string
    englishLabel?: string
    lot?: string
    patientDid?: string
  }>[]
}>

type Parts = Readonly<{ total: number; values: ReadonlyMap<number, string> }>

export function PostQuantumClinicalPreview({ locale, subjectDid, onVerify, onImport }: Readonly<{
  locale: string
  subjectDid?: string | undefined
  onVerify(parts: readonly string[]): Promise<PostQuantumClinicalResult>
  onImport?: ((parts: readonly string[]) => Promise<void>) | undefined
}>) {
  const es = locale.startsWith('es')
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [value, setValue] = useState('')
  const [parts, setParts] = useState<Parts>()
  const [result, setResult] = useState<PostQuantumClinicalResult>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [imported, setImported] = useState(false)
  const t = {
    title: es ? 'Credencial clínica postcuántica' : 'Post-quantum clinical credential',
    valueLabel: es ? 'Parte de la credencial PQC' : 'PQC credential part',
    valueHint: es ? 'Escanea, carga o pega una parte cada vez.' : 'Scan, upload or paste one part at a time.',
    scan: es ? 'Escanear QR' : 'Scan QR',
    upload: es ? 'Cargar imagen QR' : 'Upload QR image',
    verify: es ? 'Añadir parte' : 'Add part',
    verifying: es ? 'Verificando…' : 'Verifying…',
    closeCamera: es ? 'Cerrar cámara' : 'Close camera',
    cameraActive: es ? 'Cámara activa' : 'Camera active',
    cameraUnavailable: es ? 'Cámara no disponible.' : 'Camera unavailable.',
    unreadable: es ? 'No se pudo leer el QR.' : 'Could not read the QR.',
    invalidFile: es ? 'Imagen no válida.' : 'Unsupported image.',
    tooLarge: es ? 'La imagen es demasiado grande.' : 'The image is too large.',
    invalidParts: es ? 'Comprueba que las partes pertenecen a la misma credencial.' : 'Check that the parts belong to the same credential.',
    failed: es ? 'No se pudo verificar la credencial.' : 'Could not verify the credential.',
    details: es ? 'Ver datos firmados' : 'View signed claims',
    reset: es ? 'Empezar de nuevo' : 'Start again',
    close: es ? 'Cerrar' : 'Close',
    verified: es ? 'Firma verificada' : 'Signature verified',
    lot: es ? 'Lote' : 'Lot',
  }

  async function addPart(part: string) {
    if (busy) return
    const header = /^PQC([1-9][0-9]?)\/([1-9][0-9]?):[0-9A-Z $%*+./:-]+$/u.exec(part)
    const index = Number(header?.[1])
    const total = Number(header?.[2])
    if (!header || part.length > 4296 || index > total || (parts && parts.total !== total) ||
      (parts?.values.has(index) && parts.values.get(index) !== part)) {
      setError(t.invalidParts)
      return
    }
    setError('')
    setValue('')
    setResult(undefined)
    setImported(false)
    const values = new Map(parts?.values)
    values.set(index, part)
    setParts({ total, values })
    if (values.size !== total) return
    setBusy(true)
    try {
      setResult(await onVerify(Array.from({ length: total }, (_, offset) => values.get(offset + 1)!)))
    } catch {
      setError(t.failed)
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    setValue('')
    setParts(undefined)
    setResult(undefined)
    setImported(false)
    setError('')
  }

  const patientDids = [...new Set(result?.vaccinations.map(record => record.patientDid) ?? [])]
  const subjectMismatch = !!subjectDid && !!patientDids.length &&
    (patientDids.length !== 1 || patientDids[0] !== subjectDid)

  async function importRecord() {
    if (!onImport || !result || !parts || busy || imported || subjectMismatch) return
    setBusy(true)
    setError('')
    try {
      await onImport(Array.from({ length: parts.total }, (_, offset) => parts.values.get(offset + 1)!))
      setImported(true)
    } catch {
      setError(es ? 'No se pudo importar la vacunación a esta tarjeta.' : 'Could not import the vaccination to this card.')
    } finally {
      setBusy(false)
    }
  }

  return <details>
    <summary>{t.title}</summary>
    <CredentialQrCapture value={value} onChange={setValue} onVerify={addPart} copy={t} busy={busy} error={error}/>
    {parts && <p role="status">{parts.values.size}/{parts.total}</p>}
    {parts && <button type="button" disabled={busy} onClick={reset}>{t.reset}</button>}
    {result && <div>
      <p role="status">{t.verified}</p>
      {result.vaccinations.map((record, index) => <article key={index}>
        <h3>{record.label} {es && record.englishLabel && <small lang="en">({record.englishLabel})</small>}</h3>
        <span className="uhcp-pqc-code">{record.system} {record.code}</span>
        <p><time dateTime={record.date}>{new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(record.date))}</time></p>
        <p>{statusLabel(record.status, es)}{record.lot && ` · ${t.lot} ${record.lot}`}</p>
      </article>)}
      <button type="button" onClick={() => dialog.current?.showModal()}>{t.details}</button>
      {subjectMismatch && <p role="alert">
        {es
          ? 'El DID de paciente firmado no coincide con el DID de la tarjeta seleccionada. Para importar se necesita verificar el historial del cambio de proveedor.'
          : 'The signed patient DID does not match the selected card DID. Import requires verified provider-change history.'}
        {' '}{patientDids.filter(Boolean).join(', ')} · {subjectDid}
      </p>}
      {onImport && !subjectMismatch && result.vaccinations.length > 0 && <button type="button" disabled={busy || imported} onClick={() => void importRecord()}>
        {es ? 'Importar al historial' : 'Import into history'}
      </button>}
      {imported && <p role="status">{es ? 'Vacunación importada' : 'Vaccination imported'}</p>}
      <dialog ref={dialog} aria-labelledby={id}>
        <h3 id={id}>{t.details}</h3>
        <pre className="uhcp-pqc-claims" tabIndex={0}>{JSON.stringify(result.document, null, 2)}</pre>
        <form method="dialog"><button>{t.close}</button></form>
      </dialog>
    </div>}
  </details>
}

function statusLabel(status: string, es: boolean): string {
  switch (status) {
    case 'completed': return es ? 'Completada' : 'Completed'
    case 'entered-in-error': return es ? 'Registro erróneo' : 'Entered in error'
    case 'not-done': return es ? 'No administrada' : 'Not administered'
    default: return status
  }
}

const clinicalDisplay = new Map([
  ['org.hl7.fhir.sid.cvx|113', { system: 'CVX', es: 'Tétanos y difteria (Td, adultos)', en: 'Tetanus and diphtheria (Td, adults)' }],
  ['no.whocc.atcvet|QI07AA02', { system: 'ATCvet', es: 'Rabia', en: 'Rabies' }],
])

/** Localized presentation of the signed source document. Labels are not signed claims. */
export function createPostQuantumClinicalResult(document: Record<string, unknown>, locale: string): PostQuantumClinicalResult {
  const records = document.resourceType === 'Bundle'
    ? fhirVaccinationRecords(document)
    : jsonApiVaccinationRecords(document)
  const vaccinations = records.flatMap(({date, status, coding, lot, patientDid}) => {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(date) ||
      typeof status !== 'string' || typeof coding !== 'string') return []
    const parsedDate = new Date(date)
    if (!Number.isFinite(+parsedDate) || parsedDate.toISOString().slice(0, 10) !== date) return []
    const [system, code, extra] = coding.split('|')
    if (!system || !code || extra !== undefined) return []
    const display = clinicalDisplay.get(coding)
    return [{
      date, status, code,
      system: display?.system ?? system,
      label: (locale.startsWith('es') ? display?.es : display?.en) ?? code,
      ...(display ? { englishLabel: display.en } : {}),
      ...(typeof lot === 'string' ? { lot } : {}),
      ...(patientDid ? { patientDid } : {}),
    }]
  })
  return { document, vaccinations }
}

function jsonApiVaccinationRecords(document: Record<string, unknown>) {
  if (!Array.isArray(document.data)) throw new TypeError('Expected JSON:API resource data')
  const entries = document.data
  return entries.flatMap(entry => {
    if (entry?.type !== 'org.hl7.fhir.api.Immunization') return []
    const attributes = entry.attributes ?? {}
    const matches = entries.filter(patient =>
      patient?.type === 'org.hl7.fhir.api.Patient' && patient.id === attributes.patient)
    const identifier = matches.length === 1 ? matches[0].attributes?.identifier : undefined
    return [{ date: attributes.date, status: attributes.status, coding: attributes['vaccine-code'],
      lot: attributes['lot-number'], patientDid: typeof identifier === 'string' && identifier.startsWith('did:web:') ? identifier : undefined }]
  })
}

function fhirVaccinationRecords(document: Record<string, unknown>) {
  if (!Array.isArray(document.entry)) throw new TypeError('Expected FHIR Bundle entries')
  const entries = document.entry
  return entries.flatMap(({ resource }) => {
    if (resource?.resourceType !== 'Immunization') return []
    const reference = resource.patient?.reference
    const patients = typeof reference === 'string' ? entries.filter(entry =>
      entry.resource?.resourceType === 'Patient' && (entry.fullUrl === reference ||
        (typeof entry.resource.id === 'string' && `Patient/${entry.resource.id}` === reference))) : []
    const identifiers = patients.length === 1 && Array.isArray(patients[0].resource.identifier)
      ? patients[0].resource.identifier.flatMap(({ value }: { value?: unknown }) =>
        typeof value === 'string' && value.startsWith('did:web:') ? [value] : []) : []
    const firstCoding = resource.vaccineCode?.coding?.[0]
    const aliases = new Map([
      ['http://hl7.org/fhir/sid/cvx', 'org.hl7.fhir.sid.cvx'],
      ['http://www.whocc.no/atcvet', 'no.whocc.atcvet'],
    ])
    const coding = firstCoding?.system && firstCoding?.code
      ? `${aliases.get(firstCoding.system) ?? firstCoding.system}|${firstCoding.code}` : undefined
    return [{ date: resource.occurrenceDateTime, status: resource.status, coding, lot: resource.lotNumber,
      patientDid: identifiers.length === 1 ? identifiers[0] : undefined }]
  })
}

/** Adapts the portals' authenticated verification responses to their shared preview. */
export function readPostQuantumClinicalPreview(value: unknown, locale: string): PostQuantumClinicalResult {
  if (!value || typeof value !== 'object' || !('verification' in value) ||
    !value.verification || typeof value.verification !== 'object' ||
    !('status' in value.verification) || value.verification.status !== 'verified' ||
    !('document' in value.verification) || !value.verification.document ||
    typeof value.verification.document !== 'object' || Array.isArray(value.verification.document)) {
    throw new TypeError('Expected a verified post-quantum clinical document')
  }
  return createPostQuantumClinicalResult(value.verification.document as Record<string, unknown>, locale)
}
