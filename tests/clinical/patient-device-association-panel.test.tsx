// Flow contract: show the subject's device assignments and send only a selected device or association to authorized host callbacks, keep published coding filters effective for the authorized device, and keep reading history bound to the selected patient and device.
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { normalizeVitalSignDeviceBatch, projectVitalSignObservationR4, VitalSignsCodes } from 'fhir-data-utils-ts/vital-sign-observations'
import { REPOSITORY_SAFE_EXAMPLES as example } from 'sos-data-utils-ts/repository-privacy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DeviceObservationsPanel, PatientDeviceAssociationPanel, type DeviceObservationBundle } from '../../src/clinical/index.js'

const copy = {
  title: 'Dispositivos',
  subtitle: 'Mediciones del paciente',
  description: 'Gestiona los dispositivos que registran mediciones para este paciente.',
  associatedDevices: 'Dispositivos asociados',
  noAssociatedDevices: 'No hay dispositivos asociados',
  selectDevice: 'Dispositivo disponible',
  chooseDevice: 'Selecciona un dispositivo',
  noAvailableDevices: 'No hay dispositivos disponibles',
  associateDevice: 'Asociar dispositivo',
  disassociateDevice: (label: string) => `Desasociar ${label}`,
  loading: 'Cargando dispositivos',
}
const available = { reference: `urn:uuid:${example.organizationScopedResources.placeUuid}`, label: 'Pulsómetro' }
const associated = { id: example.resourceUuid,
  reference: `urn:uuid:${example.organizationScopedResources.scheduleUuid}`, label: 'Termómetro' }
const props = { subjectKey: example.subjectCardProviders.humanIndexDid, copy, available: [available], associated: [associated] }

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows the published observation types before the first reading without sharing patient credentials', async () => {
  const observationDefinitionUrl = 'https://manufacturer.example/monitoring/version-2.json'
  const observationTypes = [VitalSignsCodes.BodyTemperature, VitalSignsCodes.HeartRate]
  const fetchDescription = vi.fn(async () => Response.json({
    resourceType: 'Bundle', type: 'collection', entry: [
      { resource: { resourceType: 'DeviceDefinition', modelNumber: 'fixture-monitor', version: ['2.0'] } },
      ...observationTypes.map(({ system, code, display }) => ({
        resource: { resourceType: 'ObservationDefinition', code: { coding: [{ system, code, display }] } },
      })),
    ],
  }))
  vi.stubGlobal('fetch', fetchDescription)
  const read = vi.fn(async () => ({ observations: [], observationDefinitionUrl }))
  render(<PatientDeviceAssociationPanel {...props} observationAccess={{ locale: 'es', read }} />)
  expect(fetchDescription).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Ver lecturas de Termómetro' }))
  expect(await screen.findByRole('checkbox', { name: 'Frecuencia cardíaca' })).toBeTruthy()
  expect(screen.getByRole('checkbox', { name: 'Temperatura corporal' })).toBeTruthy()
  expect(screen.getByText('No hay lecturas para estos filtros.')).toBeTruthy()
  expect(fetchDescription).toHaveBeenCalledWith(observationDefinitionUrl, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    headers: { accept: 'application/fhir+json, application/json' }, signal: expect.any(AbortSignal),
  })
})

it('matches a published code when the reading reports it alongside a manufacturer coding', async () => {
  const publishedCode = VitalSignsCodes.BodyTemperature
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    resourceType: 'Bundle', type: 'collection', entry: [
      { resource: { resourceType: 'ObservationDefinition', code: { coding: [publishedCode] } } },
    ],
  })))
  const observations = normalizeVitalSignDeviceBatch({
    subjectReference: `Patient/${example.resourceUuid}`, deviceReference: `Device/${associated.reference.slice('urn:uuid:'.length)}`,
    readings: [{ kind: 'temperature', entryId: example.resourceUuid, value: 38, measuredAt: example.organizationScopedResources.slotStart }],
  }).map(projectVitalSignObservationR4).map(reading => ({
    ...reading,
    code: { coding: [
      { system: 'https://manufacturer.example/codes', code: 'fixture-temperature', display: 'Temperatura del monitor' },
      ...reading.code.coding,
    ] },
  }))
  const read = vi.fn(async () => ({ observations, observationDefinitionUrl: 'https://manufacturer.example/monitoring/version-2.json' }))
  render(<PatientDeviceAssociationPanel {...props} observationAccess={{ locale: 'es', read }} />)
  fireEvent.click(screen.getByRole('button', { name: 'Ver lecturas de Termómetro' }))
  fireEvent.click(await screen.findByRole('checkbox', { name: 'Temperatura corporal' }))
  expect(screen.getByText(/38.*°C/u)).toBeTruthy()
  expect(screen.queryByRole('checkbox', { name: 'Temperatura del monitor' })).toBeNull()
})

it('keeps filters from existing readings if the public description is unavailable', async () => {
  const fetchDescription = vi.fn(async () => new Response(null, { status: 404 }))
  vi.stubGlobal('fetch', fetchDescription)
  const observations = normalizeVitalSignDeviceBatch({
    subjectReference: `Patient/${example.resourceUuid}`, deviceReference: `Device/${associated.reference.slice('urn:uuid:'.length)}`,
    readings: [{ kind: 'temperature', entryId: example.resourceUuid, value: 38, measuredAt: example.organizationScopedResources.slotStart }],
  }).map(projectVitalSignObservationR4)
  const read = vi.fn(async () => ({ observations, observationDefinitionUrl: 'https://manufacturer.example/monitoring/version-2.json' }))
  render(<PatientDeviceAssociationPanel {...props} observationAccess={{ locale: 'es', read }} />)
  fireEvent.click(screen.getByRole('button', { name: 'Ver lecturas de Termómetro' }))
  expect(await screen.findByRole('checkbox', { name: 'Temperatura corporal' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Temperatura corporal' })).toBeTruthy()
})

it('reopens retained readings for a removed device without offering another removal', async () => {
  const readSources = vi.fn(async () => ({ devices: [available, associated] }))
  const read = vi.fn(async () => ({ observations: [] }))
  const onDisassociate = vi.fn()
  render(<PatientDeviceAssociationPanel {...props} observationAccess={{ locale: 'en', readSources, read }}
    onDisassociate={onDisassociate} />)
  fireEvent.click(screen.getByText(copy.title))
  expect(readSources).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Devices with previous readings'))
  const previous = await screen.findByRole('list', { name: 'Devices with previous readings' })
  expect(within(previous).queryByText(associated.label)).toBeNull()
  fireEvent.click(within(previous).getByRole('button', { name: `View readings for ${available.label}` }))
  expect(await screen.findByRole('button', { name: 'Close readings' })).toBeTruthy()
  expect(read).toHaveBeenCalledWith(available.reference, undefined, expect.any(AbortSignal))
  expect(onDisassociate).not.toHaveBeenCalled()
})

it('keeps a single previous-readings disclosure as assignment controls change', () => {
  const observationAccess = { locale: 'en', readSources: vi.fn(async () => ({ devices: [] })), read: vi.fn(async () => ({ observations: [] })) }
  const renderPanel = (active: boolean) => <PatientDeviceAssociationPanel {...props} observationAccess={observationAccess}
    available={active ? [] : [available]} associated={active ? [associated] : []} onAssociate={vi.fn()} />
  const view = render(renderPanel(false))
  view.rerender(renderPanel(true))
  view.rerender(renderPanel(false))
  expect(screen.getAllByText('Devices with previous readings', { exact: true })).toHaveLength(1)
})

it('shows confirmed removal controls only for the device covered by the withdrawal grant', () => {
  const subject = { type: 'Patient' as const, identifier: { value: props.subjectKey } }
  const code = { text: 'Temperature', coding: [] }
  const devices = [available, associated].map(device => ({ ...device, id: device.reference.slice('urn:uuid:'.length) }))
  const bundle: DeviceObservationBundle = { resourceType: 'Bundle', type: 'collection', entry: devices.flatMap(device => {
    const resources: DeviceObservationBundle['entry'][number]['resource'][] = [
      { resourceType: 'Device', id: device.id, patient: subject, deviceName: [{ name: device.label, type: 'user-friendly-name' }] },
      { resourceType: 'DeviceMetric', id: `${device.id}-metric`, source: { reference: `Device/${device.id}` }, type: code, category: 'measurement' },
      { resourceType: 'Observation', id: `${device.id}-reading`, subject, device: { reference: `DeviceMetric/${device.id}-metric` },
        status: 'final', code, effectiveDateTime: example.organizationScopedResources.slotStart, valueInteger: 37 },
    ]
    return resources.map(resource => ({ fullUrl: `${example.httpsBaseUrl}/${resource.resourceType}/${resource.id}`, resource }))
  }) }
  const remove = vi.fn(async () => undefined)
  render(<DeviceObservationsPanel bundle={bundle} subjectIdentifier={props.subjectKey} locale="en"
    onWithdraw={remove} withdrawableDeviceReference={available.reference} />)
  fireEvent.click(screen.getByText('Device observations'))
  expect(screen.getByLabelText('View readings')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Remove reading' }))
  expect(screen.getByText('Remove this reading from this individual’s record?')).toBeTruthy()
  expect(remove).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  fireEvent.change(screen.getByLabelText('Device'), { target: { value: associated.reference.slice('urn:uuid:'.length) } })
  expect(screen.queryByRole('button', { name: 'Remove reading' })).toBeNull()
})

describe('PatientDeviceAssociationPanel', () => {
  it('uses a named disclosure and submits the selected device and the exact association', () => {
    const associate = vi.fn()
    const disassociate = vi.fn()
    render(<PatientDeviceAssociationPanel {...props} onAssociate={associate} onDisassociate={disassociate} />)
    fireEvent.click(screen.getByText(copy.title))
    expect(screen.getByRole('region', { name: copy.title }).getAttribute('aria-describedby')).toBeTruthy()
    const selector = screen.getByLabelText(copy.selectDevice)
    fireEvent.change(selector, { target: { value: available.reference } })
    fireEvent.click(screen.getByRole('button', { name: copy.associateDevice }))
    expect(associate).toHaveBeenCalledExactlyOnceWith(available.reference)
    fireEvent.click(screen.getByRole('button', { name: copy.disassociateDevice(associated.label) }))
    expect(disassociate).toHaveBeenCalledExactlyOnceWith(associated)
  })

  it('shows associated devices during read-only access and disables mutations while saving', () => {
    const associate = vi.fn()
    const disassociate = vi.fn()
    const { rerender } = render(<PatientDeviceAssociationPanel {...props} />)
    fireEvent.click(screen.getByText(copy.title))
    expect(screen.getByText(associated.label)).toBeTruthy()
    expect(screen.queryByLabelText(copy.selectDevice)).toBeNull()
    expect(screen.queryByRole('button', { name: copy.disassociateDevice(associated.label) })).toBeNull()
    rerender(<PatientDeviceAssociationPanel {...props} busy onAssociate={associate} onDisassociate={disassociate} />)
    fireEvent.click(screen.getByRole('button', { name: copy.disassociateDevice(associated.label) }))
    expect(disassociate).not.toHaveBeenCalled()
    expect(screen.getByRole('region', { name: copy.title }).getAttribute('aria-busy')).toBe('true')
  })

  it('clears the selected device when the presenter opens a different patient', () => {
    const associate = vi.fn()
    const { rerender } = render(<PatientDeviceAssociationPanel {...props} onAssociate={associate} />)
    fireEvent.click(screen.getByText(copy.title))
    fireEvent.change(screen.getByLabelText(copy.selectDevice), { target: { value: available.reference } })
    rerender(<PatientDeviceAssociationPanel {...props} subjectKey={example.subjectCardProviders.animalIndexDid}
      onAssociate={associate} />)
    expect((screen.getByLabelText(copy.selectDevice) as HTMLSelectElement).value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: copy.associateDevice }))
    expect(associate).not.toHaveBeenCalled()
  })
})

it('opens only the selected device’s observations, keeps the view after removal, and resets on patient change', async () => {
  const deviceReference = `Device/${associated.reference.slice('urn:uuid:'.length)}`
  const readings = normalizeVitalSignDeviceBatch({
    subjectReference: `Patient/${example.resourceUuid}`, deviceReference,
    readings: [{ kind: 'temperature', entryId: example.resourceUuid, value: 38, measuredAt: example.organizationScopedResources.slotStart }],
  }).map(projectVitalSignObservationR4)
  const read = vi.fn(async () => ({ observations: readings }))
  const observationAccess = { locale: 'es', read }
  const { rerender } = render(<PatientDeviceAssociationPanel {...props} observationAccess={observationAccess} />)
  expect(read).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Ver lecturas de Termómetro' }))
  expect(await screen.findByText(/38.*°C|38.*Cel/u)).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Temperatura corporal' })).toBeTruthy()
  expect(read).toHaveBeenCalledWith(associated.reference, undefined, expect.any(AbortSignal))
  rerender(<PatientDeviceAssociationPanel {...props} associated={[]} observationAccess={observationAccess} />)
  expect(screen.getByRole('heading', { name: 'Temperatura corporal' })).toBeTruthy()
  rerender(<PatientDeviceAssociationPanel {...props} associated={[]} subjectKey={example.subjectCardProviders.animalIndexDid}
    observationAccess={observationAccess} />)
  expect(screen.queryByRole('heading', { name: 'Temperatura corporal' })).toBeNull()
})

it('keeps paging available when an authorized page has no readings for the selected device', async () => {
  const cursor = example.resourceUuid
  const nextReadings = normalizeVitalSignDeviceBatch({
    subjectReference: `Patient/${example.resourceUuid}`, deviceReference: `Device/${associated.reference.slice('urn:uuid:'.length)}`,
    readings: [{ kind: 'temperature', entryId: example.resourceUuid, value: 38, measuredAt: example.organizationScopedResources.slotStart }],
  }).map(projectVitalSignObservationR4)
  const read = vi.fn(async (_device: string, after: string | undefined) =>
    after === cursor ? { observations: nextReadings } : { observations: [], next: cursor })
  render(<PatientDeviceAssociationPanel {...props} observationAccess={{ locale: 'es', read }} />)
  fireEvent.click(screen.getByRole('button', { name: 'Ver lecturas de Termómetro' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Cargar más lecturas' }))
  expect(await screen.findByRole('heading', { name: 'Temperatura corporal' })).toBeTruthy()
  expect(read).toHaveBeenLastCalledWith(associated.reference, cursor, expect.any(AbortSignal))
  expect(screen.queryByRole('button', { name: 'Cargar más lecturas' })).toBeNull()
})

it('withdraws the exact reading revision after confirmation and refreshes the device history', async () => {
  const deviceReference = `Device/${associated.reference.slice('urn:uuid:'.length)}`
  const [reading] = normalizeVitalSignDeviceBatch({
    subjectReference: `Patient/${example.resourceUuid}`, deviceReference,
    readings: [{ kind: 'temperature', entryId: example.resourceUuid, value: 38, measuredAt: example.organizationScopedResources.slotStart }],
  }).map(projectVitalSignObservationR4)
  if (!reading) throw new Error('Expected the shared test reading.')
  const read = vi.fn().mockResolvedValueOnce({
    observations: [{ ...reading, meta: { versionId: '4' } }], mayWithdraw: true,
  }).mockResolvedValueOnce({ observations: [], mayWithdraw: false })
  const withdraw = vi.fn().mockRejectedValueOnce(new Error('Connection interrupted.')).mockResolvedValueOnce(undefined)
  render(<PatientDeviceAssociationPanel {...props} observationAccess={{ locale: 'es', read, withdraw }} />)
  fireEvent.click(screen.getByRole('button', { name: 'Ver lecturas de Termómetro' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Eliminar lectura' }))
  expect(withdraw).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar eliminación' }))
  expect((await screen.findByRole('alert')).textContent).toBe('No se pudo retirar la lectura.')
  expect(withdraw).toHaveBeenCalledWith({
    deviceReference: associated.reference,
    operationId: expect.any(String),
    observations: [{ id: reading.id, revision: 4 }],
  })
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar eliminación' }))
  expect(await screen.findByText('No hay lecturas para estos filtros.')).toBeTruthy()
  expect(withdraw).toHaveBeenCalledTimes(2)
  expect(withdraw.mock.calls[1]).toEqual(withdraw.mock.calls[0])
  expect(read).toHaveBeenLastCalledWith(associated.reference, undefined, expect.any(AbortSignal))
})

it('keeps legacy and read-only pages visible without offering withdrawal', async () => {
  const [reading] = normalizeVitalSignDeviceBatch({
    subjectReference: `Patient/${example.resourceUuid}`, deviceReference: `Device/${associated.reference.slice('urn:uuid:'.length)}`,
    readings: [{ kind: 'temperature', entryId: example.resourceUuid, value: 38, measuredAt: example.organizationScopedResources.slotStart }],
  }).map(projectVitalSignObservationR4)
  if (!reading) throw new Error('Expected the shared test reading.')
  const withdraw = vi.fn()
  for (const snapshot of [
    { observations: [reading], mayWithdraw: true },
    { observations: [{ ...reading, meta: { versionId: '4' } }], mayWithdraw: false },
  ]) {
    const read = vi.fn().mockResolvedValue(snapshot)
    const { unmount } = render(<PatientDeviceAssociationPanel {...props} observationAccess={{ locale: 'es', read, withdraw }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver lecturas de Termómetro' }))
    expect(await screen.findByRole('heading', { name: 'Temperatura corporal' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Eliminar lectura' })).toBeNull()
    unmount()
  }
})
