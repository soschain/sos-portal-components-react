type HeartRateCharacteristic = EventTarget & {
  readonly value?: DataView
  startNotifications(): Promise<unknown>
}
type HeartRateDevice = EventTarget & {
  readonly name?: string
  readonly gatt?: {
    connect(): Promise<{
      getPrimaryService(name: string): Promise<{
        getCharacteristic(name: string): Promise<HeartRateCharacteristic>
      }>
    }>
    disconnect(): void
  }
}
type BrowserBluetooth = {
  requestDevice(options: { filters: { services: string[] }[] }): Promise<HeartRateDevice>
}

export function browserBluetooth() {
  return typeof navigator === 'undefined' ? undefined :
    (navigator as Navigator & { bluetooth?: BrowserBluetooth }).bluetooth
}

/** Bluetooth SIG Heart Rate Service 1.0, Heart Rate Measurement flags. */
export function decodeHeartRateMeasurement(packet: DataView): number | undefined {
  if (packet.byteLength < 2) return
  const flags = packet.getUint8(0)
  const wide = (flags & 1) !== 0
  if ((flags & 6) === 4 || (wide && packet.byteLength < 3)) return
  const heartRate = wide ? packet.getUint16(1, true) : packet.getUint8(1)
  if (heartRate > 0) return heartRate
}

/** Call from a user gesture. GATT heart rate notifications carry no wall-clock timestamp. */
export async function connectBrowserHeartRate(input: {
  bluetooth?: BrowserBluetooth
  signal: AbortSignal
  onReading: (reading: { heartRate: number; source: string; receivedAt: string }) => void
  onDisconnect: () => void
}): Promise<() => void> {
  const { bluetooth = browserBluetooth(), signal } = input
  if (!bluetooth) throw new Error('bluetooth_unavailable')
  signal.throwIfAborted()
  const device = await bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }] })
  signal.throwIfAborted()
  const gatt = device.gatt
  if (!gatt) throw new Error('bluetooth_gatt_unavailable')
  let characteristic: HeartRateCharacteristic | undefined
  let closed = false

  function onNotification() {
    const packet = characteristic?.value
    if (closed || !packet) return
    const heartRate = decodeHeartRateMeasurement(packet)
    if (heartRate === undefined) return
    input.onReading({ heartRate, source: device.name || 'Bluetooth sensor', receivedAt: new Date().toISOString() })
  }

  function close() {
    if (closed) return
    closed = true
    signal.removeEventListener('abort', close)
    device.removeEventListener('gattserverdisconnected', onDisconnect)
    characteristic?.removeEventListener('characteristicvaluechanged', onNotification)
    gatt?.disconnect()
  }

  function onDisconnect() {
    close()
    input.onDisconnect()
  }

  signal.addEventListener('abort', close, { once: true })
  device.addEventListener('gattserverdisconnected', onDisconnect)
  try {
    const server = await gatt.connect()
    if (closed) {
      gatt.disconnect()
      throw new Error('bluetooth_connection_closed')
    }
    const service = await server.getPrimaryService('heart_rate')
    characteristic = await service.getCharacteristic('heart_rate_measurement')
    if (closed) throw new Error('bluetooth_connection_closed')
    characteristic.addEventListener('characteristicvaluechanged', onNotification)
    await characteristic.startNotifications()
    if (closed) throw new Error('bluetooth_connection_closed')
    return close
  } catch (reason) {
    close()
    throw reason
  }
}
