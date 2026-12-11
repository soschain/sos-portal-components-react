'use client'

import { useRef, useState } from 'react'
import { deviceObservationCopy } from './device-observations.js'

export type DeviceObservationWithdrawal = Readonly<{
  operationId: string
  deviceReference: string
  observations: readonly Readonly<{ id: string; revision: number }>[]
}>

export function useDeviceObservationWithdrawal(
  locale: string,
  onWithdraw?: (intent: DeviceObservationWithdrawal) => Promise<void>,
) {
  const copy = deviceObservationCopy(locale)
  const [selection, setSelection] = useState<DeviceObservationWithdrawal>()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const submitting = useRef(false)

  async function confirm() {
    if (!onWithdraw || !selection || submitting.current) return
    submitting.current = true
    setSaving(true)
    setFailed(false)
    try {
      await onWithdraw(selection)
      setSelection(undefined)
    } catch {
      setFailed(true)
    } finally {
      submitting.current = false
      setSaving(false)
    }
  }

  return (deviceReference: string, id: string, revision: number) => {
    if (!onWithdraw) return null
    if (selection?.deviceReference === deviceReference
      && selection.observations[0]?.id === id && selection.observations[0].revision === revision) {
      return <div className="uhcp-reading-confirmation" role="group" aria-label={copy.warning}>
        <p>{copy.warning}</p>
        <button type="button" data-destructive disabled={saving} onClick={() => void confirm()}>{copy.confirm}</button>
        <button type="button" disabled={saving} onClick={() => setSelection(undefined)}>{copy.cancel}</button>
        {failed && <p role="alert">{copy.failed}</p>}
      </div>
    }
    return <button type="button" className="uhcp-reading-remove" aria-label={copy.withdraw} title={copy.withdraw} disabled={saving} onClick={() => {
      setFailed(false)
      setSelection({ operationId: crypto.randomUUID(), deviceReference, observations: [{ id, revision }] })
    }}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 7h16m-14 0 1 14h10l1-14M9 7V4h6v3m-5 4v6m4-6v6" />
      </svg>
    </button>
  }
}
