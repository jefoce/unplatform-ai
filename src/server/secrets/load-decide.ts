import 'server-only'

import type { SecretProbeResult } from '@/core/secrets/keychain-access'

import { type AccessDecision, decideAccess } from './access'
import { readStored } from './backend'
import { fileBackend } from './file'
import { isStale, readWithDecision, resolveOwnership, waitForAction } from './load-read'
import {
  applyEnvOnly,
  applyStoredValues,
  logSecretOp,
  notifySecrets,
  settleDecisionGate,
  state,
} from './state'
import type { SecretBackend } from './types'

export interface BackendGenerationParams {
  backend: SecretBackend
  generation: number
  platform: NodeJS.Platform
}

export async function loadSkipped(params: BackendGenerationParams): Promise<void> {
  const { backend, generation } = params

  state.probeState = state.skipState ?? 'has-access'

  if (state.implicitFallback) {
    state.requiresFileConsent = state.storageChoice !== 'file'
  }

  logSecretOp('read')
  const stored = await backend.getAll()

  if (isStale(generation)) {
    return
  }

  applyStoredValues({ backend, stored })
  state.loaded = true
  state.settled = true
  state.loadError = null
  state.denied = false
  state.prompt = null
  state.restoreAvailable = false
  notifySecrets()
  settleDecisionGate(generation)
}

export async function loadLegacy(params: BackendGenerationParams): Promise<void> {
  const { backend, generation, platform } = params
  const loaded = await readStored(backend, platform)

  if (isStale(generation)) {
    return
  }

  state.backend = loaded.backend

  if (loaded.backend.kind === 'file' && backend.kind !== 'file') {
    state.storage = 'file'
    state.probeState = 'no-secure-store'
  } else {
    state.probeState = 'has-access'
  }

  applyStoredValues({ backend: loaded.backend, stored: loaded.stored })
  state.loaded = true
  state.settled = true
  state.loadError = null
  state.denied = false
  notifySecrets()
  settleDecisionGate(generation)
}

export interface ProbeLoadParams extends BackendGenerationParams {
  probe: SecretProbeResult
}

export async function loadProbe(params: ProbeLoadParams): Promise<void> {
  const { backend, probe, generation, platform } = params

  if (probe.state === 'no-secure-store' && platform === 'linux' && backend.kind !== 'file') {
    state.backend = fileBackend()
    state.backendMode = 'skip'
    state.skipState = 'no-secure-store'
    state.implicitFallback = true
    state.storage = 'file'
    state.requiresFileConsent = state.storageChoice !== 'file'
  }

  let isOwned = false

  if (probe.state === 'has-access' || probe.state === 'needs-access') {
    isOwned = resolveOwnership()
  }

  const decision = decideAccess({
    probe,
    isOwned,
    isDismissedRestore: state.dismissedRestore,
    isDismissedExplain: state.dismissedExplain,
    platform,
  })

  if (isStale(generation)) {
    return
  }

  await applyDecision({ decision, generation })
}

interface ApplyDecisionParams {
  decision: AccessDecision
  generation: number
}

async function applyDecision(params: ApplyDecisionParams): Promise<void> {
  const { decision, generation } = params

  state.probeState = decision.probeState
  state.restoreAvailable = decision.restoreAvailable
  state.denied = decision.denied
  state.loadError = decision.loadError

  if (decision.action === 'fallback-file') {
    state.requiresFileConsent = state.storageChoice !== 'file'
  }

  if (decision.action === 'prompt' && decision.prompt) {
    await waitAtPrompt(decision, generation)

    return
  }

  if (decision.action === 'read') {
    await readWithDecision({
      backend: state.backend as SecretBackend,
      generation,
      isRestore: false,
    })

    settleDecisionGate(generation)

    return
  }

  if (decision.action === 'fallback-file') {
    const backend = state.backend as SecretBackend

    logSecretOp('read')
    const stored = await backend.getAll()

    if (isStale(generation)) {
      return
    }

    applyStoredValues({ backend, stored })
    state.loaded = true
    state.settled = true
    state.prompt = null
    state.loadError = null
    state.denied = false
    notifySecrets()
    settleDecisionGate(generation)

    return
  }

  if (decision.action === 'empty') {
    applyEnvOnly()
    state.loaded = true
    state.settled = true
    state.prompt = null
    notifySecrets()
    settleDecisionGate(generation)

    return
  }

  applyEnvOnly()
  state.loaded = false
  state.settled = true
  state.prompt = null
  notifySecrets()
  settleDecisionGate(generation)
}

async function waitAtPrompt(decision: AccessDecision, generation: number): Promise<void> {
  const prompt = decision.prompt

  if (!prompt) {
    return
  }

  state.prompt = prompt
  state.settled = false
  notifySecrets()
  settleDecisionGate(generation)

  const action = await waitForAction()

  if (isStale(generation)) {
    return
  }

  if (action === 'not-now') {
    state.prompt = null

    if (prompt.kind === 'restore') {
      state.dismissedRestore = true
    } else {
      state.dismissedExplain = true
    }

    applyEnvOnly()
    state.loaded = false
    state.settled = true
    notifySecrets()

    return
  }

  state.isReading = true
  notifySecrets()

  await readWithDecision({
    backend: state.backend as SecretBackend,
    generation,
    isRestore: action === 'restore' || prompt.kind === 'restore',
  })
}
