import 'server-only'

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

import { isRecord } from '@/core/guards'
import { type EngineDeviceSetting, EngineDeviceSettingSchema } from '@/core/settings/engine-device'

import { DATA_DIR, SETTINGS_FILE } from '../paths'

const DEFAULT_ENGINE_DEVICE: EngineDeviceSetting = { device: 'auto' }

interface SettingsFile {
  engineDevice?: unknown
}

function readSettings(): SettingsFile {
  try {
    const raw: unknown = JSON.parse(readFileSync(SETTINGS_FILE, 'utf8'))

    if (isRecord(raw)) {
      return raw
    }

    return {}
  } catch {
    return {}
  }
}

/**
 * Device the built-in engines run on.
 * Read at every spawn, so a change lands on the next one.
 */
export function readEngineDevice(): EngineDeviceSetting {
  const parsed = EngineDeviceSettingSchema.safeParse(readSettings().engineDevice)

  if (parsed.success) {
    return parsed.data
  }

  return DEFAULT_ENGINE_DEVICE
}

export function writeEngineDevice(setting: EngineDeviceSetting): void {
  const next: SettingsFile = { ...readSettings(), engineDevice: setting }
  const temp = `${SETTINGS_FILE}.tmp`

  mkdirSync(DATA_DIR, { recursive: true })
  writeFileSync(temp, JSON.stringify(next, null, 2))
  renameSync(temp, SETTINGS_FILE)
}
