import { z } from 'zod'

import { ENGINE_DEVICES, type EngineDeviceSetting } from '@/core/settings/engine-device'
import { readLocal, writeLocal } from '@/lib/local-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

const EngineDeviceSettingSchema = z.object({
  device: z.enum(ENGINE_DEVICES),
  deviceId: z.number().int().min(0).optional(),
})

const DEFAULT_DEVICE: EngineDeviceSetting = { device: 'auto' }

export function readEngineDevice(): EngineDeviceSetting {
  return readLocal(STORAGE_KEYS.engineDevice, EngineDeviceSettingSchema).value ?? DEFAULT_DEVICE
}

export function writeEngineDevice(setting: EngineDeviceSetting): void {
  writeLocal(STORAGE_KEYS.engineDevice, setting)
}
