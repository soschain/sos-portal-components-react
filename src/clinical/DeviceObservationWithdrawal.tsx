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
      return <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className="app-secondary-action" disabled={saving} onClick={() => void confirm()}>{copy.confirm}</button>
        <button type="button" className="app-secondary-action" disabled={saving} onClick={() => setSelection(undefined)}>{copy.cancel}</button>
        {failed && <p role="alert">{copy.failed}</p>}
      </div>
    }
    return <button type="button" className="app-secondary-action mt-2" disabled={saving} onClick={() => {
      setFailed(false)
      setSelection({ operationId: crypto.randomUUID(), deviceReference, observations: [{ id, revision }] })
    }}>{copy.withdraw}</button>
  }
}
