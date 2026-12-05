'use client'

import { useState } from 'react'
import { ClinicalTimeline } from './ClinicalTimeline.js'
import { deviceObservationLabel, type DeviceObservationBundle, type DeviceObservationResource } from './device-observations.js'

const labels = {
  en: {
    title: 'Device observations', device: 'Device', kind: 'Observation type',
    from: 'From', to: 'To', date: 'Date', time: 'Time', useToday: 'Use today', useCurrentTime: 'Use current time',
    previous: 'Previous', next: 'Next', showAll: 'Show all', empty: 'No readings match these filters.',
    withdraw: 'Report incorrect patient', confirm: 'Withdraw reading', cancel: 'Cancel', failed: 'The reading could not be withdrawn.',
  },
  es: {
    title: 'Observaciones de dispositivos', device: 'Dispositivo', kind: 'Tipo de observación',
    from: 'Desde', to: 'Hasta', date: 'Fecha', time: 'Hora', useToday: 'Usar hoy', useCurrentTime: 'Usar hora actual',
    previous: 'Anterior', next: 'Siguiente', showAll: 'Ver todas', empty: 'No hay lecturas para estos filtros.',
    withdraw: 'Marcar paciente incorrecto', confirm: 'Retirar lectura', cancel: 'Cancelar', failed: 'No se pudo retirar la lectura.',
  },
}

export type DeviceObservationWithdrawal = Readonly<{
  operationId: string
  deviceReference: string
  observations: readonly Readonly<{ id: string; revision: number }>[]
}>

export function DeviceObservationsPanel({ bundle, subjectIdentifier, locale, onWithdraw }: Readonly<{
  bundle: DeviceObservationBundle
  subjectIdentifier: string
  locale: string
  onWithdraw?: (intent: DeviceObservationWithdrawal) => Promise<void>
}>) {
  const [requestedDevice, selectDevice] = useState('')
  const [withdrawal, selectWithdrawal] = useState<DeviceObservationWithdrawal>()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const copy = locale.startsWith('es') ? labels.es : labels.en
  const resources = bundle.entry.map(entry => entry.resource)
  const devices = resources.filter((resource): resource is Extract<DeviceObservationResource, { resourceType: 'Device' }> =>
    resource.resourceType === 'Device' &&
    resource.patient.identifier.value === subjectIdentifier)
  const device = devices.find(candidate => candidate.id === requestedDevice) ?? devices[0]
  if (!device) return null

  async function withdraw() {
    if (!onWithdraw || !withdrawal || saving) return
    setSaving(true)
    setFailed(false)
    try {
      await onWithdraw(withdrawal)
      selectWithdrawal(undefined)
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  const metrics = resources.filter((resource): resource is Extract<DeviceObservationResource, { resourceType: 'DeviceMetric' }> =>
    resource.resourceType === 'DeviceMetric' &&
    resource.source.reference === `Device/${device.id}`)
  const metricByReference = new Map(metrics.map(metric => [`DeviceMetric/${metric.id}`, metric]))
  const readings = resources.flatMap(resource => {
    if (resource.resourceType !== 'Observation' || resource.subject.identifier.value !== subjectIdentifier) return []
    const metric = metricByReference.get(resource.device.reference)
    if (!metric) return []
    const value = resource.valueQuantity?.value ?? resource.valueInteger
    if (value === undefined) return []
    const unit = resource.valueQuantity?.unit
    return [{
      id: resource.id,
      title: deviceObservationLabel(metric.type, locale),
      dateTime: resource.effectiveDateTime,
      facets: { kind: [metric.id] },
      content: <>
        <p className="mt-2 text-lg font-semibold">{new Intl.NumberFormat(locale).format(value)}{unit ? ` ${unit}` : ''}</p>
        {onWithdraw && (withdrawal?.observations[0]?.id === resource.id
          ? <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="app-secondary-action" disabled={saving} onClick={() => void withdraw()}>{copy.confirm}</button>
            <button type="button" className="app-secondary-action" disabled={saving} onClick={() => selectWithdrawal(undefined)}>{copy.cancel}</button>
            {failed && <p role="alert">{copy.failed}</p>}
          </div>
          : <button type="button" className="app-secondary-action mt-2" disabled={saving} onClick={() => {
            setFailed(false)
            selectWithdrawal({ operationId: crypto.randomUUID(), deviceReference: `urn:uuid:${device.id}`,
              observations: [{ id: resource.id, revision: 0 }] })
          }}>{copy.withdraw}</button>)}
      </>,
    }]
  })
  const deviceLabel = (candidate: typeof device) => {
    const name = candidate.deviceName[0]
    return name ? deviceObservationLabel({ text: name.name, ...(name._name && { _text: name._name }) }, locale) : candidate.id
  }

  return <details className="app-panel mt-4 rounded-[2rem] p-5 sm:p-6">
    <summary className="cursor-pointer text-xl font-bold text-foreground">{copy.title}</summary>
    <div role="group" aria-label={copy.title} className="device-observations-panel mt-4 space-y-4">
      {devices.length === 1
        ? <p className="font-semibold">{deviceLabel(device)}</p>
        : <label className="flex flex-wrap items-center gap-2 font-semibold">
          {copy.device}
          <select className="rounded-lg border border-border bg-background p-2" value={device.id} onChange={event => selectDevice(event.target.value)}>
            {devices.map(candidate => <option key={candidate.id} value={candidate.id}>{deviceLabel(candidate)}</option>)}
          </select>
        </label>}
      <ClinicalTimeline
        key={device.id}
        entries={readings}
        facets={[{ id: 'kind', label: copy.kind, options: metrics.map(metric => ({
          id: metric.id,
          label: deviceObservationLabel(metric.type, locale),
        })) }]}
        locale={locale}
        timeZone={Intl.DateTimeFormat().resolvedOptions().timeZone}
        labels={copy}
      />
    </div>
  </details>
}
