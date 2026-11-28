import { type EngineDeviceSetting, EngineDeviceSettingSchema } from '@/core/settings/engine-device'

import { readLocal, writeLocal } from './local-store'
import { STORAGE_KEYS } from './storage-keys'

const DEFAULT_DEVICE: EngineDeviceSetting = { device: 'auto' }

export function readEngineDevice(): EngineDeviceSetting {
  return readLocal(STORAGE_KEYS.engineDevice, EngineDeviceSettingSchema).value ?? DEFAULT_DEVICE
}

export function writeEngineDevice(setting: EngineDeviceSetting): void {
  writeLocal(STORAGE_KEYS.engineDevice, setting)
}
