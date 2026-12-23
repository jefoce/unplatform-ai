import 'server-only'

import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import { isNonEmptyString } from '@/core/guards'
import type { SecretAccessAction, SecretProbeResult } from '@/core/secrets/keychain-access'

import { HttpError } from '../errors'
import { writeSecretsOwned } from '../settings/store'
import { withLock } from '../sync/lock'
import { KEYCHAIN_SAVE_DENIED_ERROR } from './access'
import { selectSecretsBackend } from './backend'
import { loadLegacy, loadProbe, loadSkipped } from './load-decide'
import { failLoad, hasStoredValues, isStale, readWithDecision } from './load-read'
import { secretsOs } from './os'
import {
  applyStoredValues,
  clearDecisionGate,
  logSecretOp,
  notifySecrets,
  openDecisionGate,
  state,
  waitForDecision,
} from './state'

export interface SecretsReadyParams {
  platform?: NodeJS.Platform
}

/**
 * Starts or waits for the one-time load.
 */
export function secretsReady(params: SecretsReadyParams = {}): Promise<void> {
  const platform = params.platform ?? secretsOs()

  state.loading ??= loadSecrets(platform)

  return state.loading
}

/**
 * Resolves once the probe reached a decision, before any interactive read.
 */
export function secretsDecided(): Promise<void> {
  return waitForDecision()
}

/**
 * Starts the load and resolves after the probe decides, never during an interactive key read.
 */
export async function secretsReadyForRead(params: SecretsReadyParams = {}): Promise<void> {
  void secretsReady(params)
  await waitForDecision()
}

function canReadStoredKeys(): boolean {
  return (
    state.restoreAvailable ||
    state.probeState === 'needs-access' ||
    state.probeState === 'has-access'
  )
}

async function readForWrite(generation: number): Promise<void> {
  const backend = state.backend

  if (isNil(backend)) {
    throw new HttpError(409, 'Keychain not loaded')
  }

  state.isReading = true

  try {
    logSecretOp('read')
    const stored = await backend.getAll()

    if (isStale(generation)) {
      throw new HttpError(409, 'Keychain not loaded')
    }

    applyStoredValues({ backend, stored })
    state.loaded = true
    state.isReading = false
    state.settled = true
    state.denied = false
    state.loadError = null
    state.prompt = null

    if (hasStoredValues(stored)) {
      writeSecretsOwned(true)
      state.restoreAvailable = false
    }

    notifySecrets()
  } catch (error) {
    state.isReading = false

    if (error instanceof HttpError) {
      throw error
    }

    console.error('[unplatform-ai] secrets load failed', error)

    throw new HttpError(409, KEYCHAIN_SAVE_DENIED_ERROR)
  }
}

/**
 * Waits for loaded keys and reads them interactively first when a write needs them.
 */
export async function secretsReadyForWrite(): Promise<void> {
  await secretsReady()

  if (isNonEmptyString(state.loadError)) {
    if (state.denied) {
      throw new HttpError(409, KEYCHAIN_SAVE_DENIED_ERROR)
    }

    throw new HttpError(409, 'Keychain not loaded')
  }

  if (state.loaded) {
    return
  }

  if (!canReadStoredKeys()) {
    throw new HttpError(409, 'Keychain not loaded')
  }

  if (!isNil(state.writeRead)) {
    await state.writeRead

    return
  }

  const read = readForWrite(state.generation)

  state.writeRead = read

  try {
    await read
  } finally {
    if (state.writeRead === read) {
      state.writeRead = null
    }
  }
}

/**
 * Drops a failed load and tries again, for the Settings retry button.
 */
export async function reloadSecrets(): Promise<void> {
  if (state.isReading) {
    notifySecrets()

    return
  }

  const awaiting = state.awaiting

  clearDecisionGate()
  state.awaiting = null
  awaiting?.('not-now')
  state.generation += 1
  state.loading = null
  state.loaded = false
  state.settled = false
  state.loadError = null
  state.denied = false
  state.prompt = null
  state.dismissedExplain = false
  state.dismissedRestore = false
  state.restoreAvailable = false
  state.probeState = null
  state.values.clear()
  notifySecrets()
  void secretsReady()

  await waitForDecision()
}

/**
 * Resolves an access prompt or runs a Settings restore.
 */
export async function resolveSecretAccess(action: SecretAccessAction): Promise<void> {
  const awaiting = state.awaiting

  if (!isNil(awaiting)) {
    awaiting(action)
    await Promise.resolve()

    return
  }

  if (action === 'not-now') {
    return
  }

  if (action === 'restore') {
    if (!state.restoreAvailable) {
      throw new HttpError(409, 'No keys to restore')
    }

    await withLock('secrets', async () => {
      const backend = state.backend

      if (!backend) {
        throw new HttpError(409, 'No keychain backend is ready')
      }

      await readWithDecision({ backend, generation: state.generation, isRestore: true })
    })

    return
  }

  throw new HttpError(409, 'No keychain prompt is open')
}

async function loadSecrets(platform: NodeJS.Platform): Promise<void> {
  const generation = state.generation

  openDecisionGate(generation)
  state.loadError = null
  state.denied = false

  try {
    if (!state.backend) {
      const selection = await selectSecretsBackend({ platform })

      if (isStale(generation)) {
        return
      }

      state.backend = selection.backend
      state.backendMode = selection.mode
      state.skipState = selection.skipState
      state.storage = selection.storage
      state.storageChoice = selection.storageChoice
      state.implicitFallback = selection.implicitFileFallback
      state.requiresFileConsent = selection.requiresFileConsent
    }

    const backend = state.backend

    if (isNil(backend)) {
      throw new Error('No secret backend')
    }

    if (state.backendMode === 'skip') {
      await loadSkipped({ backend, generation, platform })

      return
    }

    if (!backend.probe || state.backendMode === 'legacy') {
      await loadLegacy({ backend, generation, platform })

      return
    }

    let probe: SecretProbeResult

    logSecretOp('probe')

    try {
      probe = await backend.probe()
    } catch (error) {
      probe = { state: 'failed', names: [], error: messageOf(error) }
    }

    if (isStale(generation)) {
      return
    }

    await loadProbe({ backend, probe, generation, platform })
  } catch (error) {
    failLoad(error, generation)
  }
}
