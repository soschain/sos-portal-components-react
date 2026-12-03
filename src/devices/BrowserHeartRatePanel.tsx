'use client'

import { useEffect, useRef, useState } from 'react'
import { browserBluetooth, connectBrowserHeartRate } from './browser-heart-rate-source.js'

const labels = {
  en: {
    title: 'Device heart rate', connect: 'Connect Bluetooth sensor', disconnect: 'Disconnect sensor',
    simulation: 'Use simulated device', stop: 'Stop simulation', simulated: 'Simulated device',
    notice: 'Connect a nearby heart-rate sensor worn by someone who agrees to share. Readings stay in this browser.',
    sharingNotice: 'Connect the wearable to send pulse readings for this incident. While sharing is active, your assigned responder can view the readings you send.',
    unsupported: 'Open this Demo over HTTPS in a browser with Web Bluetooth, such as Chrome on a supported computer.',
    connecting: 'Connecting to the sensor…', waiting: 'Waiting for heart rate…',
    failed: 'Could not connect to a heart-rate sensor.', unavailable: 'Signal unavailable',
    received: 'Received', pulse: 'Heart rate',
  },
  es: {
    title: 'Pulso del dispositivo', connect: 'Conectar sensor Bluetooth', disconnect: 'Desconectar sensor',
    simulation: 'Usar dispositivo simulado', stop: 'Detener simulación', simulated: 'Dispositivo simulado',
    notice: 'Vincula un sensor de pulso cercano que lleve alguien que acepte compartir sus lecturas. Los datos se quedan en este navegador.',
    sharingNotice: 'Vincula el dispositivo para enviar el pulso de este incidente. Mientras compartas, el profesional asignado podrá ver las lecturas que envíes.',
    unsupported: 'Abre la Demo por HTTPS en un navegador con Web Bluetooth, como Chrome en un ordenador compatible.',
    connecting: 'Conectando el sensor…', waiting: 'Esperando una lectura de pulso…',
    failed: 'No se pudo conectar el sensor de pulso.', unavailable: 'Señal no disponible',
    received: 'Recibida', pulse: 'Pulso',
  },
} as const

export type BrowserHeartRateSample = Readonly<{ heartRate: number; source: string; receivedAt: string }>
type Connection = 'idle' | 'connecting' | 'connected' | 'disconnected' | 'failed' | 'unsupported' | 'simulating'
const rehearsalHeartRates = [76, 78, 80, 79, 77]

/** Browser-local device capture for a participant in a consented walkthrough. */
export function BrowserHeartRatePanel({ locale, allowSimulation = false, incidentSharing = false, onBluetoothReading, showReading = true }: {
  locale?: string
  allowSimulation?: boolean
  incidentSharing?: boolean
  onBluetoothReading?: (sample?: BrowserHeartRateSample) => void
  showReading?: boolean
}) {
  const language = locale?.startsWith('es') ? 'es' : 'en'
  const t = labels[language]
  const [sample, setSample] = useState<BrowserHeartRateSample>()
  const [connection, setConnection] = useState<Connection>('idle')
  const sensor = useRef<AbortController | null>(null)

  useEffect(() => () => sensor.current?.abort(), [])

  useEffect(() => {
    if (!sample || connection !== 'connected') return
    const timeout = setTimeout(() => {
      setSample(undefined)
      onBluetoothReading?.()
    }, 5_000)
    return () => clearTimeout(timeout)
  }, [sample, connection, onBluetoothReading])

  useEffect(() => {
    if (connection !== 'simulating') return
    let index = 0
    const timer = setInterval(() => {
      setSample({
        heartRate: rehearsalHeartRates[index % rehearsalHeartRates.length]!,
        source: t.simulated,
        receivedAt: new Date().toISOString(),
      })
      index++
    }, 1_000)
    return () => clearInterval(timer)
  }, [connection, t.simulated])

  function stop(next: Connection) {
    sensor.current?.abort()
    setSample(undefined)
    onBluetoothReading?.()
    setConnection(next)
  }

  async function connect() {
    stop('connecting')
    const bluetooth = browserBluetooth()
    if (!bluetooth) {
      setConnection('unsupported')
      return
    }
    const controller = new AbortController()
    sensor.current = controller
    try {
      await connectBrowserHeartRate({
        bluetooth,
        signal: controller.signal,
        onReading: reading => {
          setSample(reading)
          onBluetoothReading?.(reading)
        },
        onDisconnect: () => stop('disconnected'),
      })
      if (!controller.signal.aborted) setConnection('connected')
    } catch {
      if (!controller.signal.aborted) stop('failed')
    }
  }

  const bluetoothActive = connection === 'connecting' || connection === 'connected'
  const status = {
    idle: '', connecting: t.connecting, connected: t.unavailable, disconnected: t.unavailable,
    failed: t.failed, unsupported: t.unsupported, simulating: t.waiting,
  }[connection]
  return <section className="form" aria-label={t.title}>
    <p>{incidentSharing ? t.sharingNotice : t.notice}</p>
    <div className="tabs">
      <button type="button" disabled={bluetoothActive} onClick={() => void connect()}>{t.connect}</button>
      {bluetoothActive && <button type="button" onClick={() => stop('disconnected')}>{t.disconnect}</button>}
      {allowSimulation && !incidentSharing && (connection === 'simulating'
        ? <button type="button" onClick={() => stop('idle')}>{t.stop}</button>
        : <button type="button" onClick={() => stop('simulating')}>{t.simulation}</button>)}
    </div>
    {!sample && status && <p role="status">{status}</p>}
    {sample && showReading && <dl className="form">
      <div><dt>{t.pulse}</dt><dd><strong>{sample.heartRate} bpm</strong> · {sample.source}</dd></div>
      <div><dt>{t.received}</dt><dd><time dateTime={sample.receivedAt}>{new Date(sample.receivedAt).toLocaleTimeString(language)}</time></dd></div>
    </dl>}
  </section>
}
