import 'server-only'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import { FILE_STORAGE_WARNING } from '@/core/keychain-copy'
import { SECRET_NAMES, type SecretName } from '@/core/secret-names'
import {
  type SecretAccessAction,
  type SecretProbeState,
  type SecretPrompt,
  type SecretStorageChoice,
} from '@/core/secrets/keychain-access'
import type { SecretKeyStatus, SecretSource, SecretStatus } from '@/core/types'

import { globalState } from '../global-state'
import { readSecretsLeftover } from '../settings/store'
import { secretsOs } from './os'
import type { SecretBackend } from './types'

export interface Entry {
  value: string
  source: SecretSource
}

export type BackendMode = 'probe' | 'skip' | 'legacy'

interface DecisionGate {
  generation: number
  promise: Promise<void>
  resolve: () => void
}

export interface SecretsState {
  loaded: boolean
  isReading: boolean
  settled: boolean
  backend: SecretBackend | null
  values: Map<SecretName, Entry>
  listeners: Set<() => void>
  loading: Promise<void> | null
  loadError: string | null
  probeState: SecretProbeState | null
  prompt: SecretPrompt | null
  restoreAvailable: boolean
  denied: boolean
  requiresFileConsent: boolean
  storageChoice: SecretStorageChoice
  storage: SecretStorageChoice
  awaiting: ((action: SecretAccessAction) => void) | null
  dismissedRestore: boolean
  dismissedExplain: boolean
  backendInjected: boolean
  backendMode: BackendMode | null
  skipState: SecretProbeState | null
  implicitFallback: boolean
  generation: number
  decisionGate: DecisionGate | null
  writeRead: Promise<void> | null
}

function initialState(): SecretsState {
  return {
    loaded: false,
    isReading: false,
    settled: false,
    backend: null,
    values: new Map(),
    listeners: new Set(),
    loading: null,
    loadError: null,
    probeState: null,
    prompt: null,
    restoreAvailable: false,
    denied: false,
    requiresFileConsent: false,
    storageChoice: 'system',
    storage: 'system',
    awaiting: null,
    dismissedRestore: false,
    dismissedExplain: false,
    backendInjected: false,
    backendMode: null,
    skipState: null,
    implicitFallback: false,
    generation: 0,
    decisionGate: null,
    writeRead: null,
  }
}

export const state = globalState<SecretsState>('secretsAccessState', initialState)

/**
 * Resolves and drops the gate status requests wait on.
 */
export function clearDecisionGate(): void {
  const gate = state.decisionGate

  state.decisionGate = null
  gate?.resolve()
}

export function openDecisionGate(generation: number): void {
  clearDecisionGate()

  const { promise, resolve } = Promise.withResolvers<void>()

  state.decisionGate = { generation, promise, resolve }
}

/**
 * Releases status requests once the silent probe reached a decision.
 */
export function settleDecisionGate(generation: number): void {
  const gate = state.decisionGate

  if (isNil(gate) || gate.generation !== generation) {
    return
  }

  state.decisionGate = null
  gate.resolve()
}

export function waitForDecision(): Promise<void> {
  const gate = state.decisionGate

  if (isNil(gate)) {
    return Promise.resolve()
  }

  return gate.promise
}

export function notifySecrets(): void {
  for (const listener of state.listeners) {
    listener()
  }
}

/**
 * Dev-only trace of secret backend operations. Never includes values.
 */
export function logSecretOp(op: string): void {
  if (process.env.NODE_ENV !== 'development') {
    return
  }

  console.log(`[unplatform-ai] secrets ${op}`)
}

interface StoredValuesParams {
  backend: SecretBackend | null
  stored: Partial<Record<SecretName, string>>
}

/**
 * Applies stored values with env overrides taking precedence.
 */
export function applyStoredValues(params: StoredValuesParams): void {
  const { backend, stored } = params

  state.values.clear()

  for (const name of SECRET_NAMES) {
    const env = process.env[name]?.trim()

    if (isNonEmptyString(env)) {
      state.values.set(name, { value: env, source: 'env' })
      continue
    }

    const value = stored[name]

    if (backend && isNonEmptyString(value)) {
      state.values.set(name, { value, source: backend.kind })
    }
  }
}

export function applyEnvOnly(): void {
  applyStoredValues({ backend: null, stored: {} })
}

export function storedValuesFromState(): Partial<Record<SecretName, string>> {
  const values: Partial<Record<SecretName, string>> = {}

  for (const name of SECRET_NAMES) {
    const entry = state.values.get(name)

    if (entry && entry.source !== 'env') {
      values[name] = entry.value
    }
  }

  return values
}

/**
 * Short values reveal too much in the last four characters.
 */
function hintFor(value: string): string | null {
  if (value.length < 12) {
    return null
  }

  return value.slice(-4)
}

/**
 * Per-key status. Hints are the last four characters, never the value.
 */
export function buildSecretStatus(): SecretStatus {
  const keys = {} as Record<SecretName, SecretKeyStatus>

  for (const name of SECRET_NAMES) {
    const entry = state.values.get(name)

    if (!entry) {
      keys[name] = { set: false, source: null, hint: null }
      continue
    }

    keys[name] = { set: true, source: entry.source, hint: hintFor(entry.value) }
  }

  let fileWarning: string | null = null

  if (state.backend?.kind === 'file') {
    fileWarning = FILE_STORAGE_WARNING
  }

  let leftover = readSecretsLeftover()

  if (leftover === state.storage) {
    leftover = null
  }

  return {
    backend: state.backend?.kind ?? null,
    loading: !state.settled,
    loaded: state.loaded,
    isReading: state.isReading,
    loadError: state.loadError,
    keys,
    probeState: state.probeState,
    prompt: state.prompt,
    restoreAvailable: state.restoreAvailable,
    denied: state.denied,
    requiresFileConsent: state.requiresFileConsent,
    storage: state.storage,
    storageChoice: state.storageChoice,
    os: secretsOs(),
    fileWarning,
    leftover,
  }
}

interface ResetSecretsFieldsParams {
  shouldDropListeners: boolean
}

/**
 * Clears in-memory state, keeping listeners unless asked to drop them.
 */
export function resetSecretsFields(params: ResetSecretsFieldsParams): void {
  const { shouldDropListeners } = params
  const awaiting = state.awaiting

  clearDecisionGate()
  state.awaiting = null

  awaiting?.('not-now')

  if (shouldDropListeners) {
    state.listeners.clear()
  }

  const next = initialState()

  state.loaded = next.loaded
  state.isReading = next.isReading
  state.settled = next.settled
  state.backend = next.backend
  state.values.clear()
  state.loading = next.loading
  state.loadError = next.loadError
  state.probeState = next.probeState
  state.prompt = next.prompt
  state.restoreAvailable = next.restoreAvailable
  state.denied = next.denied
  state.requiresFileConsent = next.requiresFileConsent
  state.storageChoice = next.storageChoice
  state.storage = next.storage
  state.writeRead = next.writeRead
  state.dismissedRestore = next.dismissedRestore
  state.dismissedExplain = next.dismissedExplain
  state.backendInjected = next.backendInjected
  state.backendMode = next.backendMode
  state.skipState = next.skipState
  state.implicitFallback = next.implicitFallback
  state.generation += 1
}

/**
 * Status for an injected test backend.
 */
export function resetForInjectedBackend(backend: SecretBackend | null): void {
  resetSecretsFields({ shouldDropListeners: false })
  state.backend = backend
  state.backendInjected = true
  state.loaded = false
  state.isReading = false
  state.settled = false
  state.loading = null
  state.loadError = null
}
