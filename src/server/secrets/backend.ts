import 'server-only'

import { isNil } from 'lodash-es'

import type { SecretName } from '@/core/secret-names'
import type { SecretProbeState, SecretStorageChoice } from '@/core/secrets/keychain-access'

import { isDemoMode } from '../config/mock-mode'
import { desktopMode } from '../session'
import { readSecretStorage } from '../settings/store'
import { bridgeBackend, KeychainUnavailableError } from './bridge'
import { demoBackend } from './demo'
import { fileBackend } from './file'
import { keychainBackend } from './keychain'
import { secretsOs } from './os'
import { type BackendMode, logSecretOp } from './state'
import type { SecretBackend } from './types'

/**
 * UPAI_SECRETS_BACKEND=file is a development escape, not a production backend on macOS or Windows.
 */
function wantsFileBackend(platform: NodeJS.Platform): boolean {
  if (process.env.UPAI_SECRETS_BACKEND?.trim() !== 'file') {
    return false
  }

  if (process.env.NODE_ENV !== 'production') {
    return true
  }

  if (platform === 'linux') {
    return true
  }

  console.warn(
    '[unplatform-ai] UPAI_SECRETS_BACKEND=file is ignored in production on macOS and Windows',
  )

  return false
}

export interface BackendSelection {
  backend: SecretBackend
  mode: BackendMode
  skipState: SecretProbeState | null
  storage: SecretStorageChoice
  storageChoice: SecretStorageChoice
  implicitFileFallback: boolean
  requiresFileConsent: boolean
}

export interface SelectSecretsBackendParams {
  platform: NodeJS.Platform
}

/**
 * Selects the backend and whether a silent probe applies.
 */
export async function selectSecretsBackend(
  params: SelectSecretsBackendParams,
): Promise<BackendSelection> {
  const { platform } = params
  const storageChoice = readSecretStorage()
  const base = { storageChoice, implicitFileFallback: false, requiresFileConsent: false }

  if (isDemoMode()) {
    return {
      ...base,
      backend: demoBackend(),
      mode: 'skip',
      skipState: 'has-access',
      storage: 'file',
    }
  }

  if (wantsFileBackend(platform)) {
    return {
      ...base,
      backend: fileBackend(),
      mode: 'skip',
      skipState: 'has-access',
      storage: 'file',
    }
  }

  if (storageChoice === 'file') {
    return {
      ...base,
      backend: fileBackend(),
      mode: 'skip',
      skipState: 'has-access',
      storage: 'file',
    }
  }

  if (desktopMode()) {
    return {
      ...base,
      backend: bridgeBackend(),
      mode: 'probe',
      skipState: null,
      storage: 'system',
    }
  }

  const backend = await keychainBackend()

  if (!isNil(backend)) {
    return {
      ...base,
      backend,
      mode: 'probe',
      skipState: null,
      storage: 'system',
    }
  }

  if (platform === 'linux') {
    return {
      ...base,
      backend: fileBackend(),
      mode: 'skip',
      skipState: 'no-secure-store',
      storage: 'file',
      implicitFileFallback: true,
      requiresFileConsent: true,
    }
  }

  throw new KeychainUnavailableError()
}

export interface LoadedBackend {
  backend: SecretBackend
  stored: Partial<Record<SecretName, string>>
}

/**
 * Linux keeps a 0600 file fallback. macOS and Windows fail loudly instead.
 */
export async function readStored(
  backend: SecretBackend,
  platform: NodeJS.Platform = secretsOs(),
): Promise<LoadedBackend> {
  try {
    logSecretOp('read')

    return { backend, stored: await backend.getAll() }
  } catch (error) {
    if (!(error instanceof KeychainUnavailableError)) {
      throw error
    }

    if (platform !== 'linux') {
      throw error
    }

    const fallback = fileBackend()

    logSecretOp('read')

    return { backend: fallback, stored: await fallback.getAll() }
  }
}
