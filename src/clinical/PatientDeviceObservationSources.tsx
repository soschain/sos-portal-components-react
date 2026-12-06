'use client'

import { useEffect, useState } from 'react'
import type { PatientDeviceOption } from './PatientDeviceAssociationPanel.js'
import { patientDeviceHistoryCopy, type PatientDeviceObservationAccess, type PatientDeviceObservationSourcesPage } from './PatientDeviceObservationHistory.js'

const labels = {
  en: { title: 'Devices with previous readings', empty: 'No devices with previous readings.', loading: 'Loading devices', more: 'Load more devices', failed: 'Could not load previous devices.' },
  es: { title: 'Dispositivos con lecturas anteriores', empty: 'No hay dispositivos con lecturas anteriores.', loading: 'Cargando dispositivos', more: 'Cargar más dispositivos', failed: 'No se pudieron cargar los dispositivos anteriores.' },
}

export function PatientDeviceObservationSources({ associated, locale, read, selectedDevice, onSelect }: Readonly<{
  associated: readonly PatientDeviceOption[]
  locale: string
  read: NonNullable<PatientDeviceObservationAccess['readSources']>
  selectedDevice: string | undefined
  onSelect(device: PatientDeviceOption): void
}>) {
  const [request, setRequest] = useState<{ after: string | undefined }>()
  const [result, setResult] = useState<PatientDeviceObservationSourcesPage & { request: typeof request; failed?: true }>()
  const copy = labels[locale.startsWith('es') ? 'es' : 'en']
  const history = patientDeviceHistoryCopy(locale)

  useEffect(() => {
    if (!request) return undefined
    const controller = new AbortController()
    void read(request.after, controller.signal).then(page => {
      if (controller.signal.aborted) return
      setResult(previous => {
        const devices = request.after ? [...(previous?.devices ?? []), ...page.devices] : page.devices
        return { devices: [...new Map(devices.map(device => [device.reference, device])).values()], ...(page.next && { next: page.next }), request }
      })
    }).catch(() => {
      if (!controller.signal.aborted) setResult(previous => ({ devices: previous?.devices ?? [], request, failed: true }))
    })
    return () => controller.abort()
  }, [request, read])

  const priorDevices = result?.devices.filter(device => !associated.some(active => active.reference === device.reference)) ?? []
  const loading = Boolean(request && request !== result?.request)
  return <details onToggle={event => { if (event.currentTarget.open) setRequest(previous => previous ?? { after: undefined }) }}>
    <summary>{copy.title}</summary>
    {priorDevices.length > 0 && <ul aria-label={copy.title}>
      {priorDevices.map(device => <li key={device.reference}>
        <button type="button" aria-pressed={selectedDevice === device.reference} onClick={() => onSelect(device)}>{history.open(device.label)}</button>
      </li>)}
    </ul>}
    {loading && <p role="status">{copy.loading}</p>}
    {result?.failed && !loading && <p role="alert">{copy.failed} <button type="button" onClick={() => setRequest({ after: request?.after })}>{history.retry}</button></p>}
    {result?.next && !loading && <button type="button" onClick={() => setRequest({ after: result.next })}>{copy.more}</button>}
    {result && !result.failed && !result.next && !loading && priorDevices.length === 0 && <p>{copy.empty}</p>}
  </details>
}
