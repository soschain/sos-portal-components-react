// Flow contract: both portals retry the exact pending device mutation after a remount and require the removal acknowledgement before clearing it.
// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { REPOSITORY_SAFE_EXAMPLES as example } from 'sos-data-utils-ts/repository-privacy'
import { createPatientDeviceMutationStore, usePatientDeviceMutationRecovery as useRecovery } from '../../src/clinical/index.js'

type Intent = { action: 'associate' | 'disassociate'; associationId: string; deviceReference: string }
const associationId = example.resourceUuid
const deviceReference = `urn:uuid:${example.organizationScopedResources.placeUuid}`
const associated = [{ associationId, deviceReference }]

it('stores only the pending action and IDs and isolates accounts, patients and access paths', async () => {
  vi.stubGlobal('crypto', webcrypto)
  try {
    const rows = new Map<string, string>()
    const storage = () => ({ getItem: (key: string) => rows.get(key) ?? null,
      setItem: (key: string, value: string) => rows.set(key, value), removeItem: (key: string) => rows.delete(key) })
    const scope = ['personal', 'demo', example.resourceUuid, example.subjectCardProviders.humanIndexDid]
    const pending = { action: 'disassociate', associationId, deviceReference } as const
    await createPatientDeviceMutationStore(storage, scope).write(pending)
    expect([...rows.values()]).toEqual([JSON.stringify(pending)])
    expect([...rows.keys()][0]).toMatch(/^patient-device-mutation:v1:[0-9a-f]{64}$/u)
    for (const index of [1, 2, 3]) {
      await expect(createPatientDeviceMutationStore(storage, scope.map((value, at) => at === index ? 'another-context' : value)).read()).resolves.toBeUndefined()
    }
    const reloaded = createPatientDeviceMutationStore(storage, scope)
    await expect(reloaded.read()).resolves.toEqual(pending)
    await reloaded.clear(pending)
    expect(rows.size).toBe(0)
  } finally { vi.unstubAllGlobals() }
})

it.each(['associate', 'disassociate'] as const)('recovers a pending %s after a remount with its original association ID', async action => {
  const pending: Intent = { action, associationId, deviceReference }
  let current: Intent | undefined = pending
  const store = { read: async () => current, write: async (value: Intent) => { current = value }, clear: async () => { current = undefined } }
  const submit = vi.fn<(_: Intent) => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  const read = async () => ({ associated: action === 'associate' && submit.mock.calls.length > 1 ? associated : [] })
  const options = { read, submit, store }
  const first = renderHook(() => useRecovery(options))
  await waitFor(() => expect(first.result.current.error).toBe('saveFailed'))
  expect(current).toEqual(pending)
  first.unmount()
  const second = renderHook(() => useRecovery(options))
  await waitFor(() => expect(current).toBeUndefined())
  expect(submit.mock.calls.map(([intent]) => intent)).toEqual([pending, pending])
  expect(second.result.current.snapshot?.associated).toEqual(action === 'associate' ? associated : [])
  second.unmount()
})

it('writes a pending operation before sending it and keeps the same ID for a manual retry', async () => {
  let current: Intent | undefined
  const store = { read: async () => current, write: async (value: Intent) => { current = value }, clear: async () => { current = undefined } }
  let calls = 0
  const submit = vi.fn(async (intent: Intent) => { expect(current).toEqual(intent); return ++calls === 2 })
  const read = async () => ({ associated: calls === 2 ? associated : [] })
  const options = { read, submit, store, newAssociationId: () => associationId }
  const hook = renderHook(() => useRecovery(options))
  await waitFor(() => expect(hook.result.current.snapshot).toBeDefined())
  await act(async () => hook.result.current.associate(deviceReference))
  expect(current?.associationId).toBe(associationId)
  await act(async () => hook.result.current.associate(deviceReference))
  expect(current).toBeUndefined()
  expect(submit.mock.calls.at(0)?.[0]).toEqual(submit.mock.calls.at(1)?.[0])
  hook.unmount()
})
