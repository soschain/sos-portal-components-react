'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { normalizeUuid } from 'antifraud-data-utils-ts/organization-identity'

type Association = Readonly<{ associationId: string; deviceReference: string }>
export type PatientDeviceMutation = Association & Readonly<{ action: 'associate' | 'disassociate' }>
type MutationRequest = Omit<PatientDeviceMutation, 'associationId'> & { associationId?: string }
type MutationStore = Readonly<{
  read(): Promise<PatientDeviceMutation | undefined>
  write(value: PatientDeviceMutation): Promise<void>
  clear(value: PatientDeviceMutation): Promise<void>
}>

function sameMutation(left: PatientDeviceMutation, right: MutationRequest) {
  return left.action === right.action && left.deviceReference === right.deviceReference
    && (right.associationId === undefined || left.associationId === right.associationId)
}

/** The host supplies tab-scoped storage and the account, access path and patient scope. */
export function createPatientDeviceMutationStore(
  storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  scope: readonly string[],
): MutationStore {
  let key: Promise<string> | undefined
  const storageKey = () => key ??= crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(scope)))
    .then(hash => `patient-device-mutation:v1:${Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')}`)

  async function read() {
    try {
      const value = JSON.parse(storage().getItem(await storageKey()) ?? 'null')
      if (!value || (value.action !== 'associate' && value.action !== 'disassociate')
        || typeof value.associationId !== 'string' || !normalizeUuid(value.associationId)
        || typeof value.deviceReference !== 'string' || !value.deviceReference.startsWith('urn:uuid:')
        || !normalizeUuid(value.deviceReference.slice('urn:uuid:'.length))) return undefined
      return { action: value.action, associationId: value.associationId, deviceReference: value.deviceReference } as PatientDeviceMutation
    } catch { return undefined }
  }

  return {
    read,
    async write({ action, associationId, deviceReference }) {
      try { storage().setItem(await storageKey(), JSON.stringify({ action, associationId, deviceReference })) } catch { /* Storage may be unavailable. */ }
    },
    async clear(value) {
      const saved = await read()
      if (!saved || !sameMutation(saved, value)) return
      try { storage().removeItem(await storageKey()) } catch { /* Storage may be unavailable. */ }
    },
  }
}

const randomAssociationId = () => crypto.randomUUID()

export function usePatientDeviceMutationRecovery<Snapshot extends Readonly<{ associated: readonly Association[] }>>({
  read, submit, store, newAssociationId = randomAssociationId,
}: Readonly<{
  read(signal: AbortSignal): Promise<Snapshot>
  submit(mutation: PatientDeviceMutation, signal: AbortSignal): Promise<boolean>
  store?: MutationStore | undefined
  newAssociationId?: () => string
}>) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [error, setError] = useState<'loadFailed' | 'saveFailed'>()
  const [busy, setBusy] = useState(false)
  const current = useRef<{ controller: AbortController; running: boolean; pending: PatientDeviceMutation | undefined } | undefined>(undefined)

  const run = useCallback(async (session: NonNullable<typeof current.current>, requested?: MutationRequest) => {
    if (session.running || session.controller.signal.aborted) return
    session.running = true
    const { signal } = session.controller
    let pending = session.pending
    setError(undefined)
    try {
      pending ??= await store?.read()
      if (signal.aborted) return
      if (requested && pending && !sameMutation(pending, requested)) throw new Error('patient_device_mutation_pending')
      if (requested && !pending) {
        pending = { ...requested, associationId: requested.associationId ?? newAssociationId() }
        await store?.write(pending)
      }
      if (signal.aborted) return
      session.pending = pending
      if (pending) setBusy(true)
      const acknowledged = pending ? await submit(pending, signal).catch(() => false) : false
      if (signal.aborted) return
      const next = await read(signal)
      if (signal.aborted) return
      setSnapshot(next)
      if (pending) {
        const { associationId, deviceReference } = pending
        const active = next.associated.some(association => association.associationId === associationId
          && association.deviceReference === deviceReference)
        // A closed link alone cannot prove that its owner released the reservation.
        if (pending.action === 'associate' ? !active : active || !acknowledged) throw new Error('patient_device_change_unconfirmed')
        await store?.clear(pending)
        session.pending = undefined
      }
    } catch {
      if (!signal.aborted) setError(pending || requested ? 'saveFailed' : 'loadFailed')
    } finally {
      session.running = false
      if (!signal.aborted) setBusy(false)
    }
  }, [newAssociationId, read, store, submit])

  useEffect(() => {
    const session = { controller: new AbortController(), running: false, pending: undefined }
    current.current = session
    setSnapshot(undefined)
    setBusy(false)
    void run(session)
    return () => session.controller.abort()
  }, [run])

  return {
    snapshot, error, busy,
    associate: (deviceReference: string) => current.current && run(current.current, { action: 'associate', deviceReference }),
    disassociate: (intent: Association) => current.current && run(current.current, { action: 'disassociate', ...intent }),
  }
}
