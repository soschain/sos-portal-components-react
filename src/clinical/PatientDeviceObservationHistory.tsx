'use client'

import { useEffect, useId, useState } from 'react'
import { ObservationStatuses } from 'fhir-data-utils-ts'
import { VitalSignsCodes, VitalSignsUnits, type projectVitalSignObservationR4 } from 'fhir-data-utils-ts/vital-sign-observations'
import { ClinicalTimeline } from './ClinicalTimeline.js'
import { deviceObservationCopy } from './device-observations.js'
import { useDeviceObservationWithdrawal, type DeviceObservationWithdrawal } from './DeviceObservationWithdrawal.js'
import type { PatientDeviceOption } from './PatientDeviceAssociationPanel.js'

type Observation = ReturnType<typeof projectVitalSignObservationR4> & Readonly<{ meta?: { versionId: string } }>
export type PatientDeviceObservationPage = Readonly<{
  observations: readonly Observation[]
  next?: string
  mayWithdraw?: boolean
  observationDefinitionUrl?: string
}>
export type PatientDeviceObservationSourcesPage = Readonly<{ devices: readonly PatientDeviceOption[]; next?: string }>
export type PatientDeviceObservationAccess = Readonly<{
  locale: string
  read(reference: string, after: string | undefined, signal: AbortSignal): Promise<PatientDeviceObservationPage>
  readSources?(after: string | undefined, signal: AbortSignal): Promise<PatientDeviceObservationSourcesPage>
  withdraw?(intent: DeviceObservationWithdrawal): Promise<void>
}>

const historyCopy = {
  en: { open: (label: string) => `View readings for ${label}`, loading: 'Loading readings', more: 'Load more readings',
    close: 'Close readings', retry: 'Retry', failed: 'Could not load device readings.' },
  es: { open: (label: string) => `Ver lecturas de ${label}`, loading: 'Cargando lecturas', more: 'Cargar más lecturas',
    close: 'Cerrar lecturas', retry: 'Reintentar', failed: 'No se pudieron cargar las lecturas del dispositivo.' },
}

export function patientDeviceHistoryCopy(locale: string) {
  return locale.startsWith('es') ? historyCopy.es : historyCopy.en
}

const spanishLabels = new Map([
  [VitalSignsCodes.BodyWeight.claim, 'Peso corporal'],
  [VitalSignsCodes.HeartRate.claim, 'Frecuencia cardíaca'],
  [VitalSignsCodes.BloodPressure.claim, 'Presión arterial'],
  [VitalSignsCodes.SystolicBloodPressure.claim, 'Presión sistólica'],
  [VitalSignsCodes.DiastolicBloodPressure.claim, 'Presión diastólica'],
  [VitalSignsCodes.BodyTemperature.claim, 'Temperatura corporal'],
  [VitalSignsCodes.OxygenSaturation.claim, 'Saturación de oxígeno'],
  [VitalSignsCodes.RespiratoryRate.claim, 'Frecuencia respiratoria'],
])
const displayUnits = new Map([
  [VitalSignsUnits.Celsius.code, '°C'],
  [VitalSignsUnits.Fahrenheit.code, '°F'],
  [VitalSignsUnits.MillimeterOfMercury.code, 'mmHg'],
])

type DefinitionCoding = { system: string; code: string; display?: string }

function codingLabel(coding: Observation['code']['coding'][number] | undefined, locale: string) {
  const key = `${coding?.system ?? ''}|${coding?.code ?? ''}`
  const translated = locale.startsWith('es') ? spanishLabels.get(key) : undefined
  return { key, label: translated ?? coding?.display ?? deviceObservationCopy(locale).kind }
}

async function readPublicObservationDefinitions(href: string, signal: AbortSignal): Promise<DefinitionCoding[]> {
  const url = new URL(href)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return []
  const response = await fetch(url.href, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    headers: { accept: 'application/fhir+json, application/json' }, signal,
  })
  if (!response.ok) return []
  const bundle = await response.json() as {
    resourceType?: unknown; type?: unknown
    entry?: Array<{ resource?: { resourceType?: unknown; code?: { coding?: unknown[] } } }>
  } | null
  if (bundle?.resourceType !== 'Bundle' || bundle.type !== 'collection' || !Array.isArray(bundle.entry)) return []
  return bundle.entry.flatMap(entry => {
    const resource = entry?.resource
    if (resource?.resourceType !== 'ObservationDefinition' || !Array.isArray(resource.code?.coding)) return []
    return resource.code.coding.flatMap(coding => {
      if (!coding || typeof coding !== 'object') return []
      const { system, code, display } = coding as Partial<DefinitionCoding>
      return typeof system === 'string' && Boolean(system) && typeof code === 'string' && Boolean(code)
        ? [{ system, code, ...(typeof display === 'string' && display.trim() && { display }) }] : []
    })
  })
}

export function PatientDeviceObservationHistory({ id, reference, label, locale, read, withdraw, onClose }: Readonly<{
  id: string
  reference: string
  label: string
  onClose(): void
}> & PatientDeviceObservationAccess) {
  const title = useId()
  const copy = patientDeviceHistoryCopy(locale)
  const timelineCopy = deviceObservationCopy(locale)
  const [request, setRequest] = useState<{ source: typeof read; after: string | undefined }>({ source: read, after: undefined })
  const [lastResult, setResult] = useState<{
    source: typeof read
    request: typeof request
    observations: readonly Observation[]
    next?: string
    failed: boolean
    mayWithdraw?: boolean
    observationDefinitionUrl?: string
  }>()
  const [definitions, setDefinitions] = useState<{ href: string; codings: readonly DefinitionCoding[] }>()
  const result = lastResult?.source === read ? lastResult : undefined
  const observations = result?.observations ?? []
  const loading = result?.request !== request
  const failed = !loading && result?.failed
  const definitionUrl = result?.observationDefinitionUrl
  const after = request.source === read ? request.after : undefined
  const withdrawalAction = useDeviceObservationWithdrawal(locale, withdraw && result?.mayWithdraw
    ? async intent => {
      await withdraw(intent)
      setResult(undefined)
      setRequest({ source: read, after: undefined })
    }
    : undefined)

  useEffect(() => {
    const controller = new AbortController()
    void read(reference, after, controller.signal).then(page => {
      if (controller.signal.aborted) return
      const source = `Device/${reference.slice('urn:uuid:'.length)}`
      const matches = page.observations.filter(observation =>
        observation.device?.reference === source && observation.status !== ObservationStatuses.EnteredInError)
      setResult(previous => {
        const retained = after && previous?.source === read ? previous.observations : []
        const observations = [...new Map([...retained, ...matches].map(reading => [reading.id, reading])).values()]
        const mayWithdraw = page.mayWithdraw ?? Boolean(after && previous?.source === read && previous.mayWithdraw)
        return { source: read, request, observations, failed: false, mayWithdraw, ...(page.next && { next: page.next }),
          ...(typeof page.observationDefinitionUrl === 'string' && { observationDefinitionUrl: page.observationDefinitionUrl }) }
      })
    }).catch(() => {
      if (!controller.signal.aborted) setResult(previous => ({
        source: read, request, failed: true, observations: after && previous?.source === read ? previous.observations : [],
      }))
    })
    return () => controller.abort()
  }, [after, read, reference, request])

  useEffect(() => {
    if (!definitionUrl) return undefined
    const controller = new AbortController()
    void readPublicObservationDefinitions(definitionUrl, controller.signal).then(codings => {
      if (!controller.signal.aborted) setDefinitions({ href: definitionUrl, codings })
    }).catch(() => {
      if (!controller.signal.aborted) setDefinitions({ href: definitionUrl, codings: [] })
    })
    return () => controller.abort()
  }, [definitionUrl])

  const number = new Intl.NumberFormat(locale)
  const quantity = (value: NonNullable<Observation['valueQuantity']>) =>
    `${number.format(value.value)} ${displayUnits.get(value.code) ?? value.unit}`
  const options = new Map<string, string>()
  const publishedOptions = new Map<string, string>()
  if (definitions && definitions.href === definitionUrl) {
    for (const coding of definitions.codings) {
      const { key, label } = codingLabel(coding, locale)
      publishedOptions.set(key, label)
    }
  }
  const entries = observations.map(reading => {
    const publishedKeys = reading.code.coding.map(coding => codingLabel(coding, locale).key)
      .filter(key => publishedOptions.has(key))
    const { key, label: fallbackLabel } = codingLabel(reading.code.coding[0], locale)
    const readingLabel = publishedOptions.get(publishedKeys[0] ?? '') ?? fallbackLabel
    if (!publishedKeys.length) options.set(key, fallbackLabel)
    const revision = reading.meta?.versionId
    return {
      id: reading.id, title: readingLabel, dateTime: reading.effectiveDateTime, facets: { kind: publishedKeys.length ? publishedKeys : [key] },
      content: <>{reading.valueQuantity ? <p>{quantity(reading.valueQuantity)}</p>
        : <ul>{reading.component?.map(component => {
          const { key: componentKey, label: componentLabel } = codingLabel(component.code.coding[0], locale)
          return <li key={componentKey}>{componentLabel} <strong>{quantity(component.valueQuantity)}</strong></li>
        })}</ul>}
        {revision !== undefined && /^(0|[1-9][0-9]*)$/u.test(revision)
          && Number.isSafeInteger(Number(revision)) && withdrawalAction(reference, reading.id, Number(revision))}
      </>,
    }
  })

  return <section id={id} className="uhcp-patient-device-history" aria-labelledby={title} aria-busy={loading}>
    <h3 id={title}>{timelineCopy.title} · {label}</h3>
    <button type="button" onClick={onClose}>{copy.close}</button>
    {loading && <p role="status">{copy.loading}</p>}
    {failed && <p role="alert">{copy.failed} <button type="button" onClick={() => setRequest({ source: read, after })}>{copy.retry}</button></p>}
    {(observations.length > 0 || (!loading && !failed)) && <ClinicalTimeline
      key={definitionUrl ?? ''}
      entries={entries}
      facets={[{ id: 'kind', label: timelineCopy.kind, options: [...publishedOptions, ...options].map(([id, label]) => ({ id, label })) }]}
      locale={locale}
      timeZone={Intl.DateTimeFormat().resolvedOptions().timeZone}
      labels={timelineCopy}
    />}
    {!loading && result?.next && <button type="button" onClick={() => setRequest({ source: read, after: result.next })}>{copy.more}</button>}
  </section>
}
