import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import { SECRET_NAMES, type SecretName } from '@/core/secret-names'
import type { SecretAccessAction } from '@/core/secrets/keychain-access'

import { hasExistingDataDir, readSecretsOwned, writeSecretsOwned } from '../settings/store'
import { DENIED_LOAD_ERROR } from './access'
import { KeychainUnavailableError } from './bridge'
import {
  applyEnvOnly,
  applyStoredValues,
  logSecretOp,
  notifySecrets,
  settleDecisionGate,
  state,
} from './state'
import type { SecretBackend } from './types'

export function isStale(generation: number): boolean {
  return state.generation !== generation
}

export function waitForAction(): Promise<SecretAccessAction> {
  return new Promise((resolve) => {
    state.awaiting = (action) => {
      state.awaiting = null
      resolve(action)
    }
  })
}

export function hasStoredValues(stored: Partial<Record<SecretName, string>>): boolean {
  return SECRET_NAMES.some((name) => {
    return isNonEmptyString(stored[name])
  })
}

function e2eScenario(): string | null {
  if (process.env.E2E !== '1') {
    return null
  }

  const scenario = process.env.E2E_MOCK_KEYCHAIN?.trim() ?? ''

  if (isEmpty(scenario)) {
    return null
  }

  return scenario
}

export function resolveOwnership(): boolean {
  if (readSecretsOwned()) {
    return true
  }

  const scenario = e2eScenario()

  if (scenario === 'restore') {
    return false
  }

  if (!isNil(scenario)) {
    return true
  }

  if (!hasExistingDataDir()) {
    return false
  }

  writeSecretsOwned(true)

  return true
}

export interface ReadDecisionParams {
  backend: SecretBackend
  generation: number
  isRestore: boolean
}

export async function readWithDecision(params: ReadDecisionParams): Promise<void> {
  const { backend, generation, isRestore } = params

  if (!state.isReading) {
    state.isReading = true
    notifySecrets()
  }

  try {
    logSecretOp('read')
    const stored = await backend.getAll()

    if (isStale(generation)) {
      return
    }

    applyStoredValues({ backend, stored })
    state.loaded = true
    state.isReading = false
    state.settled = true
    state.denied = false
    state.loadError = null
    state.prompt = null

    if (isRestore || hasStoredValues(stored)) {
      writeSecretsOwned(true)
      state.restoreAvailable = false
    }

    notifySecrets()
  } catch (error) {
    if (isStale(generation)) {
      return
    }

    console.error('[unplatform-ai] secrets load failed', error)
    applyEnvOnly()
    state.prompt = null
    state.loaded = false
    state.isReading = false
    state.settled = true
    state.denied = true
    state.loadError = DENIED_LOAD_ERROR
    notifySecrets()
  }
}

export function failLoad(error: unknown, generation: number): void {
  if (isStale(generation)) {
    return
  }

  console.error('[unplatform-ai] secrets load failed', error)

  const isUnavailable = error instanceof KeychainUnavailableError

  state.loadError = DENIED_LOAD_ERROR

  if (isUnavailable) {
    state.loadError = 'Keys could not be saved. The system keychain is unavailable.'
  }

  state.denied = !isUnavailable
  state.loaded = false
  state.isReading = false
  state.settled = true
  state.prompt = null
  notifySecrets()
  settleDecisionGate(generation)
}
