import 'server-only'

import type { SecretName } from '@/core/secret-names'
import type { SecretAccessAction, SecretStorageChoice } from '@/core/secrets/keychain-access'
import type { SecretStatus } from '@/core/types'

import { globalState } from '../global-state'
import {
  reloadSecrets as reloadSecretsImpl,
  resolveSecretAccess as resolveSecretAccessImpl,
  secretsDecided as secretsDecidedImpl,
  secretsReady as secretsReadyImpl,
  secretsReadyForRead as secretsReadyForReadImpl,
  secretsReadyForWrite as secretsReadyForWriteImpl,
  type SecretsReadyParams,
} from './load'
import {
  getSecret as readSecret,
  secretsSettled as savesSettled,
  setSecrets as saveSecrets,
} from './save'
import { buildSecretStatus, resetForInjectedBackend, resetSecretsFields, state } from './state'
import {
  switchSecretStorage as switchStorageImpl,
  type SwitchSecretStorageOptions,
} from './storage'
import type { SecretBackend } from './types'

const registered = globalState<Set<string>>('secretsRegistered', () => {
  return new Set()
})

/**
 * Starts or waits for the one-time load.
 */
export function secretsReady(params: SecretsReadyParams = {}): Promise<void> {
  return secretsReadyImpl(params)
}

/**
 * Waits for the probe decision without waiting for an interactive key read.
 */
export function secretsDecided(): Promise<void> {
  return secretsDecidedImpl()
}

/**
 * Starts the load and waits only for the probe decision, never an interactive read.
 */
export function secretsReadyForRead(params: SecretsReadyParams = {}): Promise<void> {
  return secretsReadyForReadImpl(params)
}

/**
 * Waits for loaded keys and reads them interactively first when a write needs them.
 */
export function secretsReadyForWrite(): Promise<void> {
  return secretsReadyForWriteImpl()
}

/**
 * Drops a failed load and tries again, for the Settings retry button.
 */
export function reloadSecrets(): Promise<void> {
  return reloadSecretsImpl()
}

/**
 * Resolves an access prompt or runs a Settings restore.
 */
export function resolveSecretAccess(action: SecretAccessAction): Promise<void> {
  return resolveSecretAccessImpl(action)
}

/**
 * Moves saved keys to the selected store and persists the choice after success.
 */
export function switchSecretStorage(
  target: SecretStorageChoice,
  options: SwitchSecretStorageOptions = {},
): Promise<void> {
  return switchStorageImpl(target, options)
}

/**
 * Sync read from memory. Use this instead of reading process.env directly.
 */
export function getSecret(name: SecretName): string | null {
  return readSecret(name)
}

/**
 * Applies changes at once (null removes). Env keys are read-only.
 * `isWanted` is asked right before the first write. A no throws, and nothing is written.
 */
export function setSecrets(
  changes: Partial<Record<SecretName, string | null>>,
  isWanted?: () => boolean,
): Promise<void> {
  return saveSecrets(changes, isWanted)
}

/**
 * Resolves once every save that was already running or waiting is through.
 */
export function secretsSettled(): Promise<void> {
  return savesSettled()
}

/**
 * Per-key status. Hints are the last four characters, never the value.
 */
export function secretStatus(): SecretStatus {
  return buildSecretStatus()
}

/**
 * Registers one listener per process, so a hot reload cannot add duplicates.
 */
export function registerSecretsListener(name: string, listener: () => void): void {
  if (registered.has(name)) {
    return
  }

  registered.add(name)
  onSecretsChange(listener)
}

/**
 * Fires after a save. Returns an unsubscribe function.
 */
export function onSecretsChange(listener: () => void): () => void {
  state.listeners.add(listener)

  return () => {
    return state.listeners.delete(listener)
  }
}

/**
 * Test hook: installs a backend and clears loaded values.
 */
export function __setSecretsBackendForTests(backend: SecretBackend | null): void {
  resetForInjectedBackend(backend)
}

/**
 * Test hook: drops all in-memory secret state.
 */
export function __resetSecretsForTests(): void {
  resetSecretsFields({ shouldDropListeners: true })
  registered.clear()
}
