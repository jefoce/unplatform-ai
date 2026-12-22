import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import type { SecretName } from '@/core/secret-names'
import type { SecretStorageChoice } from '@/core/secrets/keychain-access'

import { isDemoMode } from '../config/mock-mode'
import { HttpError } from '../errors'
import { desktopMode } from '../session'
import { writeSecretsOwned, writeSecretStorage } from '../settings/store'
import { withLock } from '../sync/lock'
import { NO_SECURE_STORE_MESSAGE } from './access'
import { selectSecretsBackend } from './backend'
import { bridgeBackend } from './bridge'
import { clearSecretsFile, fileBackend } from './file'
import { keychainBackend } from './keychain'
import { moveStoredSecrets } from './move'
import { secretsOs } from './os'
import { applyStoredValues, notifySecrets, state, storedValuesFromState } from './state'
import type { SecretBackend } from './types'

type Values = Partial<Record<SecretName, string>>

async function assertSystemAccess(backend: SecretBackend): Promise<void> {
  if (!backend.probe) {
    return
  }

  const probe = await backend.probe()

  if (probe.state === 'no-secure-store') {
    throw new HttpError(409, NO_SECURE_STORE_MESSAGE)
  }

  if (probe.state === 'failed') {
    throw new HttpError(409, probe.error ?? NO_SECURE_STORE_MESSAGE)
  }
}

async function createSystemBackend(): Promise<SecretBackend> {
  if (isDemoMode()) {
    throw new HttpError(409, 'No system keychain in demo mode')
  }

  if (desktopMode()) {
    const backend = bridgeBackend()

    await assertSystemAccess(backend)

    return backend
  }

  const backend = await keychainBackend()

  if (isNil(backend)) {
    throw new HttpError(409, NO_SECURE_STORE_MESSAGE)
  }

  await assertSystemAccess(backend)

  return backend
}

interface FinishStorageSwitchParams {
  storage: SecretStorageChoice
  backend: SecretBackend
  stored: Values
}

function finishStorageSwitch(params: FinishStorageSwitchParams): void {
  const { storage, backend, stored } = params

  state.backend = backend

  if (storage === 'file') {
    state.backendMode = 'skip'
    state.skipState = 'has-access'
  } else {
    state.backendMode = 'probe'
    state.skipState = null
  }

  state.storage = storage
  state.storageChoice = storage
  state.implicitFallback = false
  state.requiresFileConsent = false
  state.probeState = 'has-access'
  state.prompt = null
  state.restoreAvailable = false
  state.denied = false
  state.loadError = null
  state.dismissedRestore = false
  state.dismissedExplain = false
  state.loaded = true
  state.settled = true
  state.loading = Promise.resolve()
  applyStoredValues({ backend, stored })
  writeSecretsOwned(true)
  notifySecrets()
}

interface RestoreChoiceParams {
  source: SecretBackend
  targetBackend: SecretBackend
}

async function restoreChoiceOnFailure(params: RestoreChoiceParams): Promise<void> {
  const { source, targetBackend } = params

  try {
    await moveStoredSecrets(targetBackend, source)
  } catch {
    // The move error still surfaces when the rollback cannot finish.
  }
}

export interface SwitchSecretStorageOptions {
  isEmpty?: boolean
}

async function closeOpenPrompt(): Promise<void> {
  if (!state.awaiting) {
    return
  }

  const loading = state.loading

  state.awaiting('not-now')

  if (loading) {
    await loading
  }
}

async function switchToEmptyFile(): Promise<void> {
  const targetBackend = fileBackend()
  const stored = await targetBackend.getAll()

  if (isEmpty(stored)) {
    await clearSecretsFile()
  }

  writeSecretStorage('file')
  finishStorageSwitch({ storage: 'file', backend: targetBackend, stored })
}

async function applyStorageSwitch(
  target: SecretStorageChoice,
  options: SwitchSecretStorageOptions,
): Promise<void> {
  await closeOpenPrompt()

  if (options.isEmpty === true && target === 'file') {
    await switchToEmptyFile()

    return
  }

  let source = state.backend

  if (!source) {
    const selection = await selectSecretsBackend({ platform: secretsOs() })

    source = selection.backend
    state.backend = source
    state.backendMode = selection.mode
    state.skipState = selection.skipState
    state.storage = selection.storage
    state.storageChoice = selection.storageChoice
    state.implicitFallback = selection.implicitFileFallback
    state.requiresFileConsent = selection.requiresFileConsent
  }

  const isSameFile = target === 'file' && source.kind === 'file'
  const isSameSystem = target === 'system' && source.kind === 'keychain'

  if (isSameFile) {
    const stored = await source.getAll()

    writeSecretStorage(target)
    finishStorageSwitch({ storage: target, backend: source, stored })

    return
  }

  if (isSameSystem) {
    writeSecretStorage(target)

    finishStorageSwitch({
      storage: target,
      backend: source,
      stored: storedValuesFromState(),
    })

    return
  }

  let targetBackend: SecretBackend

  if (target === 'file') {
    targetBackend = fileBackend()
  } else {
    targetBackend = await createSystemBackend()
  }

  const stored = await moveStoredSecrets(source, targetBackend)

  try {
    writeSecretStorage(target)
  } catch (error) {
    await restoreChoiceOnFailure({ source, targetBackend })

    throw error
  }

  finishStorageSwitch({ storage: target, backend: targetBackend, stored })
}

/**
 * Moves saved keys to the selected store and persists the choice after success.
 */
export async function switchSecretStorage(
  target: SecretStorageChoice,
  options: SwitchSecretStorageOptions = {},
): Promise<void> {
  await withLock('secrets', () => {
    return applyStorageSwitch(target, options)
  })
}
