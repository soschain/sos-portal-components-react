// Flow contract: capture one numbered QR at a time and show clinical details only after server verification.
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createPostQuantumClinicalResult, PostQuantumClinicalPreview } from '../../src/clinical/PostQuantumClinicalPreview.js'

afterEach(cleanup)

it('waits for both parts, sends exact chunks, and shows the localized clinical result', async () => {
  const parts = ['PQC1/2:EXAMPLE ', 'PQC2/2:PAYLOAD']
  const document = { data: [{ type: 'org.hl7.fhir.api.Immunization', id: 'resource:0', attributes: { date: '2026-12-06' } }] }
  const verify = vi.fn().mockResolvedValue({ document, vaccinations: [{
    date: '2026-12-06', status: 'completed', system: 'CVX', code: '113',
    label: 'Tétanos y difteria', englishLabel: 'Tetanus and diphtheria', lot: 'DEMO',
  }] })
  const onImport = vi.fn().mockResolvedValue(undefined)
  render(<PostQuantumClinicalPreview locale="es" onVerify={verify} onImport={onImport}/>)
  for (const part of [...parts].reverse()) {
    fireEvent.change(screen.getByLabelText('Parte de la credencial PQC'), { target: { value: part } })
    fireEvent.click(screen.getByRole('button', { name: 'Añadir parte' }))
    if (part === parts[1]) expect(verify).not.toHaveBeenCalled()
  }
  expect(await screen.findByText('6 de diciembre de 2026')).toBeTruthy()
  expect(screen.getByText('(Tetanus and diphtheria)')).toBeTruthy()
  expect(screen.getByText('CVX 113')).toBeTruthy()
  expect(verify).toHaveBeenCalledWith(parts)
  expect(screen.getByRole('button', { name: 'Ver datos firmados' })).toBeTruthy()
  expect(onImport).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Importar al historial' }))
  expect(await screen.findByText('Vacunación importada')).toBeTruthy()
  expect(onImport).toHaveBeenCalledWith(parts)
})

it('derives clinical preview information from verified JSON:API claims', async () => {
  const document = { data: [{
    type: 'org.hl7.fhir.api.Immunization',
    id: 'resource:0',
    attributes: { date: '2026-12-06', status: 'completed', 'lot-number': 'DEMO', 'vaccine-code': 'org.hl7.fhir.sid.cvx|113' },
  }] }
  const result = createPostQuantumClinicalResult(document, 'es')
  expect(result.document).toBe(document)
  expect(result.vaccinations).toEqual([expect.objectContaining({
    code: '113', system: 'CVX', date: '2026-12-06', status: 'completed', lot: 'DEMO', englishLabel: expect.any(String),
  })])
})

it('allows review of a signed FHIR vaccination when its historical patient DID differs from the selected card', async () => {
  const oldDid = 'did:web:old.example.invalid:card:patient'
  const currentDid = 'did:web:new.example.invalid:card:patient'
  const document = { resourceType: 'Bundle', type: 'collection', entry: [
    { fullUrl: 'resource:0', resource: { resourceType: 'Patient', identifier: [{ value: oldDid }] } },
    { fullUrl: 'resource:1', resource: { resourceType: 'Immunization', patient: { reference: 'resource:0' },
      occurrenceDateTime: '2026-12-06', status: 'completed', vaccineCode: { coding: [{ system: 'http://hl7.org/fhir/sid/cvx', code: '113' }] } } },
  ] }
  const result = createPostQuantumClinicalResult(document, 'es')
  expect(result.vaccinations).toHaveLength(1)
  const onImport = vi.fn()
  render(<PostQuantumClinicalPreview locale="es" subjectDid={currentDid} onImport={onImport} onVerify={async () => result}/>)
  fireEvent.change(screen.getByLabelText('Parte de la credencial PQC'), { target: { value: 'PQC1/1:EXAMPLE' } })
  fireEvent.click(screen.getByRole('button', { name: 'Añadir parte' }))
  const warning = await screen.findByRole('alert')
  expect(warning.textContent).toContain(oldDid)
  expect(warning.textContent).toContain(currentDid)
  expect(screen.queryByRole('button', { name: 'Importar al historial' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Ver datos firmados' })).toBeTruthy()
})
