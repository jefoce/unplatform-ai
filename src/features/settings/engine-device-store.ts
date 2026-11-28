import { z } from 'zod'

import { ENGINE_DEVICES, type EngineDeviceSetting } from '@/core/settings/engine-device'
import { readLocal, writeLocal } from '@/lib/local-store'

// Per-machine device choice for the built-in engines.
const ENGINE_DEVICE_KEY = 'unplatform-ai:engine-device'

const EngineDeviceSettingSchema = z.object({
  device: z.enum(ENGINE_DEVICES),
  deviceId: z.number().int().min(0).optional(),
})

const DEFAULT_DEVICE: EngineDeviceSetting = { device: 'auto' }

export function readEngineDevice(): EngineDeviceSetting {
  return readLocal(ENGINE_DEVICE_KEY, EngineDeviceSettingSchema).value ?? DEFAULT_DEVICE
}

export function writeEngineDevice(setting: EngineDeviceSetting): void {
  writeLocal(ENGINE_DEVICE_KEY, setting)
}
