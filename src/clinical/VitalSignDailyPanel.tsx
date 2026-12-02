'use client'

import { useId, useMemo, useState, type FormEvent } from 'react'
import {
  ObservationClaim,
  VitalSignUnit,
  parseObservationComponents,
  type RepeatedVitalSignReading,
  type VitalSignDailyDocument,
  type VitalSignEventTiming,
  type VitalSignKind,
  type VitalSignQuantityUnit,
} from 'fhir-data-utils-ts/vital-sign-observations'
import { dailyVitalSignCopy, type DailyVitalSignCopy } from './daily-vital-sign-copy.js'

type ReadingInput<T = RepeatedVitalSignReading> = T extends RepeatedVitalSignReading ? Omit<T, 'entryId'> : never

export type VitalSignDailySessionInput = Readonly<{
  localDate: string
  timeZone: string
  kind: VitalSignKind
  eventTiming: VitalSignEventTiming
  readings: readonly ReadingInput[]
}>

/**
 * Channel-neutral capture UI for one repeated session. It defaults to current
 * local date/time, but every timestamp remains editable before the BFF receives
 * it. Save and final confirmation are deliberately separate actions.
 */
export function VitalSignDailyPanel(input: Readonly<{
  onSave(value: VitalSignDailySessionInput): Promise<VitalSignDailyDocument | void>
  onRead(localDate: string): Promise<VitalSignDailyDocument | void>
  onFinalize(localDate: string): Promise<VitalSignDailyDocument | void>
  busy: boolean
  canCreate?: boolean
  canRead?: boolean
  canFinalize?: boolean
  locale?: string
  t?: DailyVitalSignCopy
}>) {
  const t = input.t ?? dailyVitalSignCopy(input.locale)
  const copy = dailyVitalSignCopy(input.locale)
  const titleId = useId()
  const confirmationId = useId()
  const [confirming, setConfirming] = useState(false)
  const [document, setDocument] = useState<VitalSignDailyDocument>()
  const [error, setError] = useState(false)
  const [pending, setPending] = useState(false)
  const busy = input.busy || pending
  const defaults = useMemo(defaultLocalCapture, [])
  const [localDate, setLocalDate] = useState(defaults.localDate)
  const [kind, setKind] = useState<VitalSignKind>('blood-pressure')
  const [eventTiming, setEventTiming] = useState<VitalSignEventTiming>('MORN')
  const [unit, setUnit] = useState<VitalSignQuantityUnit>(VitalSignUnit.temperature)
  const [times, setTimes] = useState(defaults.times)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    await run(async () => {
      const readings = times.map((time, index): ReadingInput => {
        const measuredAt = localDateTime(localDate, time)
        if (kind === 'blood-pressure') {
          return {
            measuredAt,
            systolic: number(form.get(`systolic-${index}`)),
            diastolic: number(form.get(`diastolic-${index}`)),
          }
        }
        return {
          measuredAt,
          value: number(form.get(`value-${index}`)),
          ...((kind === 'temperature' || kind === 'body-weight') ? { unit: selectedUnit(kind, unit) } : {}),
        }
      })
      return input.onSave({
        localDate,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        kind,
        eventTiming,
        readings,
      })
    })
  }

  async function run(action: () => Promise<VitalSignDailyDocument | void>, clearMissing = false) {
    setPending(true)
    setError(false)
    try {
      const result = await action()
      if (result || clearMissing) setDocument(result || undefined)
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }

  const day = document?.localDate === localDate ? document : undefined
  const canCreate = (input.canCreate ?? true) && day?.status !== 'final'
  const canFinalize = (input.canFinalize ?? input.canCreate ?? true) && day?.status === 'preliminary'

  return <section className="form vital-sign-daily-panel" aria-labelledby={titleId} aria-busy={busy}>
    <h3 id={titleId}>{t.vitalSignDailyTitle}</h3>
    <p className="muted">{t.vitalSignDailyHelp}</p>
    <form className="form" onSubmit={save}>
      <label>{t.vitalSignLocalDate}<input type="date" value={localDate} onChange={event => { setLocalDate(event.currentTarget.value); setConfirming(false) }} required /></label>
      {canCreate && <fieldset className="form" disabled={busy || confirming}>
        <label>{t.vitalSignEventTiming}
          <select value={eventTiming} onChange={event => setEventTiming(event.currentTarget.value as VitalSignEventTiming)}>
            <option value="MORN">{t.vitalSignMorning}</option><option value="AFT">{t.vitalSignAfternoon}</option>
            <option value="EVE">{t.vitalSignEvening}</option><option value="NIGHT">{t.vitalSignNight}</option>
          </select>
        </label>
        <label>{t.vitalSignKind}
          <select value={kind} onChange={event => setKind(event.currentTarget.value as VitalSignKind)}>
            <option value="blood-pressure">{t.vitalSignBloodPressure}</option>
            <option value="temperature">{t.vitalSignTemperature}</option>
            <option value="heart-rate">{t.vitalSignHeartRate}</option>
            <option value="oxygen-saturation">{t.vitalSignOxygenSaturation}</option>
            <option value="respiratory-rate">{t.vitalSignRespiratoryRate}</option>
            <option value="body-weight">{t.vitalSignBodyWeight}</option>
          </select>
        </label>
        {(kind === 'temperature' || kind === 'body-weight') && <label>{t.vitalSignUnit}
          <select value={selectedUnit(kind, unit)} onChange={event => setUnit(event.currentTarget.value as VitalSignQuantityUnit)}>
            {kind === 'temperature' ? <>
              <option value={VitalSignUnit.temperature}>{t.vitalSignCelsius}</option>
              <option value={VitalSignUnit.temperatureFahrenheit}>{t.vitalSignFahrenheit}</option>
            </> : <>
              <option value={VitalSignUnit.bodyWeight}>{t.vitalSignKilograms}</option>
              <option value={VitalSignUnit.bodyWeightPound}>{t.vitalSignPounds}</option>
            </>}
          </select>
        </label>}
        {times.map((time, index) => <fieldset className="daily-vital-sign-reading" key={index}>
          <legend>{t.vitalSignReading} {index + 1}</legend>
          <label>{`${t.vitalSignReading} ${index + 1} ${t.vitalSignTime}`}<input type="time" step="60" value={time} onChange={event => {
              const nextTime = event.currentTarget.value
              setTimes(current => current.map((value, position) => position === index ? nextTime : value))
            }} required /></label>
          {kind === 'blood-pressure' ? <>
            <label>{`${t.vitalSignReading} ${index + 1} ${t.vitalSignSystolic} (mmHg)`}<input name={`systolic-${index}`} type="number" min="1" step="0.1" required /></label>
            <label>{`${t.vitalSignReading} ${index + 1} ${t.vitalSignDiastolic} (mmHg)`}<input name={`diastolic-${index}`} type="number" min="1" step="0.1" required /></label>
          </> : <label>{`${t.vitalSignReading} ${index + 1} ${t.vitalSignValue}`}<input name={`value-${index}`} type="number" min="0.1" step="0.1" required /></label>}
        </fieldset>)}
        <button type="submit" data-portal-action="save-vital-sign-session" disabled={busy || confirming}>{t.vitalSignSavePreliminary}</button>
      </fieldset>}
    </form>
    {error && <p role="alert">{copy.operationFailed}</p>}
    {day && <div role="status">
      <strong>{day.status === 'final' ? copy.final : copy.draft}</strong>
      <ul>{day.observations.filter(graph => graph.primary.claims[ObservationClaim.DerivedFrom]).map(graph => {
        const { claims } = graph.primary
        const values = parseObservationComponents(graph).map(component => component.value)
        const result = values.length ? `${values.join(' / ')} mmHg` : claims[ObservationClaim.ValueQuantityNumber]
        const time = claims[ObservationClaim.EffectiveDateTime]
        return <li key={graph.primary.reference}>
          {copy.average} {time && <time dateTime={time}>{new Intl.DateTimeFormat(input.locale, {
            hour: 'numeric', minute: '2-digit', timeZone: day.timeZone,
          }).format(new Date(time))}</time>} · {result}
        </li>
      })}</ul>
    </div>}
    <div className="tabs">
      {(input.canRead ?? true) && <button type="button" data-portal-action="read-vital-sign-day" disabled={busy || confirming} onClick={() => void run(() => input.onRead(localDate), true)}>{t.vitalSignViewDay}</button>}
      {(input.canFinalize ?? input.canCreate ?? true) && day?.status !== 'final' && !confirming && <button type="button" data-portal-action="finalize-vital-sign-day" disabled={busy || !canFinalize} onClick={() => setConfirming(true)}>{t.vitalSignConfirmFinal}</button>}
    </div>
    {confirming && canFinalize && <fieldset aria-labelledby={confirmationId} disabled={busy}>
      <legend id={confirmationId}>{copy.confirmQuestion}</legend>
      <p>{copy.confirmHelp}</p>
      <button type="button" onClick={() => setConfirming(false)}>{copy.cancel}</button>
      <button type="button" onClick={() => {
        setConfirming(false)
        void run(() => input.onFinalize(localDate))
      }}>{copy.finalize}</button>
    </fieldset>}
  </section>
}

function defaultLocalCapture() {
  const now = new Date()
  const localDate = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((value, index) => index === 0 ? String(value) : String(value).padStart(2, '0')).join('-')
  const startMinute = Math.min(now.getHours() * 60 + now.getMinutes(), 23 * 60 + 55)
  return { localDate, times: [startMinute, startMinute + 2, startMinute + 4].map(timeValue) }
}

function timeValue(totalMinutes: number): string {
  return `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`
}

function localDateTime(localDate: string, time: string): string {
  const value = new Date(`${localDate}T${time}:00`)
  if (Number.isNaN(value.valueOf())) throw new TypeError('vital_sign_measured_at_invalid')
  return value.toISOString()
}

function number(value: FormDataEntryValue | null): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) throw new TypeError('vital_sign_value_invalid')
  return parsed
}

function selectedUnit(kind: 'temperature' | 'body-weight', current: VitalSignQuantityUnit): VitalSignQuantityUnit {
  if (kind === 'temperature') {
    return current === VitalSignUnit.temperatureFahrenheit ? current : VitalSignUnit.temperature
  }
  return current === VitalSignUnit.bodyWeightPound ? current : VitalSignUnit.bodyWeight
}
