// Flow contract: the standard Bluetooth notification emits valid heart rate readings and releases its connection on cleanup.
import { expect, it, vi } from 'vitest'
import { connectBrowserHeartRate, decodeHeartRateMeasurement } from '../src/devices/browser-heart-rate-source.js'

// These bytes exercise the SIG format flags, endianness and invalid lengths.
const packet = (...bytes: number[]) => new DataView(Uint8Array.from(bytes).buffer)

it('decodes both heart rate widths and drops malformed or unworn measurements', () => {
  expect(decodeHeartRateMeasurement(packet(0, 77))).toBe(77)
  expect(decodeHeartRateMeasurement(packet(1, 44, 1))).toBe(300)
  expect(decodeHeartRateMeasurement(packet(1, 44))).toBeUndefined()
  expect(decodeHeartRateMeasurement(packet(4, 77))).toBeUndefined()
})

it('listens once, reports disconnect and ignores subsequent notifications', async () => {
  const characteristic = Object.assign(new EventTarget(), {
    value: packet(0, 81),
    startNotifications: vi.fn(),
  })
  const gatt = {
    connect: async () => ({
      getPrimaryService: async () => ({ getCharacteristic: async () => characteristic }),
    }),
    disconnect: vi.fn(),
  }
  const device = Object.assign(new EventTarget(), { name: 'Test sensor', gatt })
  const bluetooth = { requestDevice: vi.fn(async () => device) }
  const onReading = vi.fn()
  const onDisconnect = vi.fn()
  const close = await connectBrowserHeartRate({ bluetooth, onReading, onDisconnect, signal: new AbortController().signal })
  characteristic.dispatchEvent(new Event('characteristicvaluechanged'))
  expect(onReading).toHaveBeenCalledWith(expect.objectContaining({ heartRate: 81, source: device.name }))
  device.dispatchEvent(new Event('gattserverdisconnected'))
  characteristic.dispatchEvent(new Event('characteristicvaluechanged'))
  expect(onReading).toHaveBeenCalledTimes(1)
  expect(onDisconnect).toHaveBeenCalledTimes(1)
  close()
})
