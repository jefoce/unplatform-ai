import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import type { SecretName } from '@/core/secret-names'
import type { SecretStorageChoice } from '@/core/secrets/keychain-access'

import { isDemoMode } from '../config/mock-mode'
import { HttpError } from '../errors'
import { desktopMode } from '../session'
import {
  clearSecretsLeftover,
  readSecretsLeftover,
  writeSecretsOwned,
  writeSecretStorage,
  writeSecretStorageMove,
} from '../settings/store'
import { withLock } from '../sync/lock'
import { NO_SECURE_STORE_MESSAGE } from './access'
import { selectSecretsBackend } from './backend'
import { bridgeBackend } from './bridge'
import { clearSecretsFile, fileBackend } from './file'
import { keychainBackend } from './keychain'
import { clearStoredSecrets, copyStoredSecrets } from './move'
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

function storageOf(backend: SecretBackend): SecretStorageChoice {
  if (backend.kind === 'file') {
    return 'file'
  }

  return 'system'
}

/**
 * Clears the store that is no longer in use. The marker stays when a key may be left there.
 */
async function clearOldStore(old: SecretBackend): Promise<void> {
  const isClean = await clearStoredSecrets(old)

  if (!isClean) {
    console.error('[unplatform-ai] old key copies are left in the previous storage')

    return
  }

  try {
    clearSecretsLeftover()
  } catch (error) {
    console.error('[unplatform-ai] could not clear the key cleanup marker', error)
  }
}

/**
 * Finishes the cleanup of an earlier move, when saving the storage already in use.
 */
async function finishLeftover(active: SecretBackend): Promise<void> {
  const leftover = readSecretsLeftover()

  if (isNil(leftover)) {
    return
  }

  if (leftover === storageOf(active)) {
    clearSecretsLeftover()

    return
  }

  if (isEmpty(await active.getAll())) {
    throw new HttpError(409, 'The current storage has no keys, so the old copies were kept')
  }

  if (leftover === 'file') {
    await clearOldStore(fileBackend())
  } else {
    await clearOldStore(await createSystemBackend())
  }

  if (!isNil(readSecretsLeftover())) {
    throw new HttpError(500, 'Could not remove the old key copies')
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

  if (readSecretsLeftover() === 'file') {
    clearSecretsLeftover()
  }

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
    await finishLeftover(source)

    return
  }

  if (isSameSystem) {
    writeSecretStorage(target)

    finishStorageSwitch({
      storage: target,
      backend: source,
      stored: storedValuesFromState(),
    })

    await finishLeftover(source)

    return
  }

  let targetBackend: SecretBackend

  if (target === 'file') {
    targetBackend = fileBackend()
  } else {
    targetBackend = await createSystemBackend()
  }

  const copy = await copyStoredSecrets(source, targetBackend)

  // The choice is saved before the old keys go, so a crash never leaves it on an empty store.
  try {
    writeSecretStorageMove(target, storageOf(source))
  } catch (error) {
    await copy.undo()

    throw error
  }

  finishStorageSwitch({ storage: target, backend: targetBackend, stored: copy.values })
  await clearOldStore(source)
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
