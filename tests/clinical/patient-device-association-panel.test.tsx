// Flow contract: show the subject's device assignments and send only a selected device or association to authorized host callbacks.
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { REPOSITORY_SAFE_EXAMPLES as example } from 'sos-data-utils-ts/repository-privacy'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PatientDeviceAssociationPanel } from '../../src/clinical/index.js'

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

afterEach(cleanup)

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
