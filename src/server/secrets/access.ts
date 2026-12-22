import 'server-only'

import { isEmpty, isNil, uniq } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import { SECRET_NAMES } from '@/core/secret-names'
import type {
  SecretProbeResult,
  SecretProbeState,
  SecretPrompt,
  SecretPromptKind,
} from '@/core/secrets/keychain-access'

export const DENIED_LOAD_ERROR = 'Keychain access was denied or timed out'

export const KEYCHAIN_SAVE_DENIED_ERROR = "Keys weren't saved. Allow keychain access first."

export const FILE_STORAGE_REQUIRED_MESSAGE =
  'Confirm file storage before saving keys (file-storage-required)'

export const NO_SECURE_STORE_MESSAGE = 'No secure store is available on this system'

export interface AccessDecisionParams {
  probe: SecretProbeResult
  isOwned: boolean
  isDismissedRestore: boolean
  isDismissedExplain: boolean
  platform: NodeJS.Platform
}

type AccessAction = 'read' | 'empty' | 'prompt' | 'fallback-file' | 'failed' | 'unavailable'

export interface AccessDecision {
  action: AccessAction
  probeState: SecretProbeState
  prompt: SecretPrompt | null
  restoreAvailable: boolean
  denied: boolean
  requiresFileConsent: boolean
  loadError: string | null
}

interface AccessBase {
  probeState: SecretProbeState
  prompt: null
  restoreAvailable: false
  denied: false
  requiresFileConsent: false
  loadError: null
}

interface PromptForParams {
  kind: SecretPromptKind
  platform: NodeJS.Platform
  names: string[]
}

interface BrokenProbeParams {
  probe: SecretProbeResult
  base: AccessBase
  platform: NodeJS.Platform
}

interface AccessWithNamesParams {
  probe: SecretProbeResult
  base: AccessBase
  names: string[]
  accessParams: AccessDecisionParams
}

function promptFor(params: PromptForParams): SecretPrompt {
  const { kind, platform, names } = params

  return { kind, os: platform, names, keyType: 'system' }
}

function decisionBase(probe: SecretProbeResult): AccessBase {
  return {
    probeState: probe.state,
    prompt: null,
    restoreAvailable: false,
    denied: false,
    requiresFileConsent: false,
    loadError: null,
  }
}

function decideBrokenProbe(params: BrokenProbeParams): AccessDecision | null {
  const { probe, base, platform } = params

  if (probe.state === 'no-secure-store') {
    if (platform === 'linux') {
      return { ...base, action: 'fallback-file', requiresFileConsent: true }
    }

    return {
      ...base,
      action: 'failed',
      denied: true,
      loadError: probe.error ?? NO_SECURE_STORE_MESSAGE,
    }
  }

  if (probe.state === 'failed') {
    return {
      ...base,
      action: 'failed',
      denied: true,
      loadError: probe.error ?? DENIED_LOAD_ERROR,
    }
  }

  if (probe.state === 'no-keys') {
    return { ...base, action: 'empty' }
  }

  return null
}

function decideWithNames(params: AccessWithNamesParams): AccessDecision {
  const { probe, base, names, accessParams } = params
  // Attribute-only probes can report keys that need access without their names.
  const hasKeys = probe.state === 'needs-access' || !isEmpty(names)

  if (!accessParams.isOwned && hasKeys) {
    if (accessParams.isDismissedRestore) {
      return { ...base, action: 'unavailable', restoreAvailable: true }
    }

    return {
      ...base,
      action: 'prompt',
      prompt: promptFor({ kind: 'restore', platform: accessParams.platform, names }),
      restoreAvailable: true,
    }
  }

  if (probe.state === 'needs-access') {
    if (accessParams.isDismissedExplain) {
      return { ...base, action: 'unavailable' }
    }

    return {
      ...base,
      action: 'prompt',
      prompt: promptFor({ kind: 'explain', platform: accessParams.platform, names }),
    }
  }

  return { ...base, action: 'read' }
}

/**
 * Pure access state table.
 * Maps one silent probe result plus ownership and dismissal flags to the next action.
 */
export function decideAccess(params: AccessDecisionParams): AccessDecision {
  const { probe } = params

  const names = uniq(
    probe.names.filter((name) => {
      return isOneOf(SECRET_NAMES, name)
    }),
  )

  const base = decisionBase(probe)
  const broken = decideBrokenProbe({ probe, base, platform: params.platform })

  if (!isNil(broken)) {
    return broken
  }

  return decideWithNames({ probe, base, names, accessParams: params })
}
