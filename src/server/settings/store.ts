import 'server-only'

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

import { isRecord } from '@/core/guards'
import { MlxMemoryLimitSchema } from '@/core/mlx/memory-limit'
import { type SecretStorageChoice, SecretStorageSchema } from '@/core/secrets/keychain-access'
import {
  DEFAULT_ENGINE_DEVICE,
  type EngineDeviceSetting,
  EngineDeviceSettingSchema,
} from '@/core/settings/engine-device'

import { DATA_DIR, SETTINGS_FILE } from '../paths'

interface SettingsFile {
  engineDevice?: unknown
  secretStorage?: unknown
  secretsOwned?: unknown
  secretsLeftover?: unknown
  mlxMemoryLimitGb?: unknown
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

function writeSettings(patch: Partial<SettingsFile>): void {
  const next: SettingsFile = { ...readSettings(), ...patch }
  const temp = `${SETTINGS_FILE}.tmp`

  mkdirSync(DATA_DIR, { recursive: true })
  writeFileSync(temp, JSON.stringify(next, null, 2))
  renameSync(temp, SETTINGS_FILE)
}

/**
 * True when the storage folder existed before this launch.
 * Upgrades with local data keep ownership of keys they already had.
 */
export function hasExistingDataDir(): boolean {
  return existsSync(DATA_DIR)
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
  writeSettings({ engineDevice: setting })
}

/** Memory for one local model, or null for all this Mac can give. */
export function readMlxMemoryLimitGb(): number | null {
  const parsed = MlxMemoryLimitSchema.safeParse(readSettings().mlxMemoryLimitGb)

  if (parsed.success) {
    return parsed.data
  }

  return null
}

export function writeMlxMemoryLimitGb(gigabytes: number | null): void {
  writeSettings({ mlxMemoryLimitGb: gigabytes })
}

/**
 * Chosen secret storage, defaulting to the system keychain.
 */
export function readSecretStorage(): SecretStorageChoice {
  const parsed = SecretStorageSchema.safeParse(readSettings().secretStorage)

  if (parsed.success) {
    return parsed.data
  }

  return 'system'
}

export function writeSecretStorage(storage: SecretStorageChoice): void {
  writeSettings({ secretStorage: storage })
}

/**
 * Saves the new storage and marks the old one for cleanup, in one write.
 * A crash before the cleanup leaves the marker, never a choice that points at an empty store.
 */
export function writeSecretStorageMove(
  storage: SecretStorageChoice,
  leftover: SecretStorageChoice,
): void {
  writeSettings({ secretStorage: storage, secretsLeftover: leftover })
}

/**
 * Storage that may still hold old copies of moved keys.
 */
export function readSecretsLeftover(): SecretStorageChoice | null {
  const parsed = SecretStorageSchema.safeParse(readSettings().secretsLeftover)

  if (parsed.success) {
    return parsed.data
  }

  return null
}

export function clearSecretsLeftover(): void {
  writeSettings({ secretsLeftover: null })
}

/**
 * True after this app saved or restored keys in its own storage.
 * A missing or false marker means keys found in the OS store came from elsewhere.
 */
export function readSecretsOwned(): boolean {
  return readSettings().secretsOwned === true
}

export function writeSecretsOwned(isOwned: boolean): void {
  writeSettings({ secretsOwned: isOwned })
}
