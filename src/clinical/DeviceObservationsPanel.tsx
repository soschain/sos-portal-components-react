'use client'

import { useState } from 'react'
import { ClinicalTimeline } from './ClinicalTimeline.js'
import { deviceObservationCopy, deviceObservationLabel, type DeviceObservationBundle, type DeviceObservationResource } from './device-observations.js'
import { useDeviceObservationWithdrawal, type DeviceObservationWithdrawal } from './DeviceObservationWithdrawal.js'

export type { DeviceObservationWithdrawal } from './DeviceObservationWithdrawal.js'

export function DeviceObservationsPanel({ bundle, subjectIdentifier, locale, onWithdraw, withdrawableDeviceReference }: Readonly<{
  bundle: DeviceObservationBundle
  subjectIdentifier: string
  locale: string
  onWithdraw?: (intent: DeviceObservationWithdrawal) => Promise<void>
  withdrawableDeviceReference?: string
}>) {
  const [requestedDevice, selectDevice] = useState('')
  const withdrawalAction = useDeviceObservationWithdrawal(locale, onWithdraw)
  const copy = deviceObservationCopy(locale)
  const resources = bundle.entry.map(entry => entry.resource)
  const devices = resources.filter((resource): resource is Extract<DeviceObservationResource, { resourceType: 'Device' }> =>
    resource.resourceType === 'Device' &&
    resource.patient.identifier.value === subjectIdentifier)
  const device = devices.find(candidate => candidate.id === requestedDevice) ?? devices[0]
  if (!device) return null
  const deviceReference = `urn:uuid:${device.id}`
  const canWithdraw = withdrawableDeviceReference === undefined || withdrawableDeviceReference === deviceReference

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
        {canWithdraw && withdrawalAction(deviceReference, resource.id, 0)}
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
