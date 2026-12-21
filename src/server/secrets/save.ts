import 'server-only'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import { R2_NAMES, type SecretName } from '@/core/secret-names'

import { HttpError } from '../errors'
import { writeSecretsOwned } from '../settings/store'
import { withLock } from '../sync/lock'
import { FILE_STORAGE_REQUIRED_MESSAGE } from './access'
import { secretsReady } from './load'
import { type Entry, notifySecrets, state } from './state'
import type { SecretBackend } from './types'

/**
 * Sync read from memory. Use this instead of reading process.env directly.
 */
export function getSecret(name: SecretName): string | null {
  return state.values.get(name)?.value ?? null
}

/**
 * Applies changes at once (null removes). Env keys are read-only.
 */
export async function setSecrets(
  changes: Partial<Record<SecretName, string | null>>,
): Promise<void> {
  await withLock('secrets', () => {
    return applySecrets(changes)
  })
}

async function applySecrets(changes: Partial<Record<SecretName, string | null>>): Promise<void> {
  await secretsReady()

  if (isNonEmptyString(state.loadError)) {
    throw new HttpError(409, 'Keychain not loaded')
  }

  const backend = state.backend

  if (!backend) {
    throw new HttpError(500, 'No secret backend available')
  }

  if (backend.kind === 'file' && state.requiresFileConsent) {
    throw new HttpError(409, FILE_STORAGE_REQUIRED_MESSAGE)
  }

  const entries = Object.entries(changes) as [SecretName, string | null][]
  const next = nextValues({ entries, backend })

  assertR2Group(next)
  await persistEntries({ entries, backend })

  state.values = next
  state.restoreAvailable = false
  state.prompt = null
  writeSecretsOwned(true)
  notifySecrets()
}

interface NextValuesParams {
  entries: [SecretName, string | null][]
  backend: SecretBackend
}

function nextValues(params: NextValuesParams): Map<SecretName, Entry> {
  const { entries, backend } = params
  const next = new Map(state.values)

  for (const [name, value] of entries) {
    if (state.values.get(name)?.source === 'env') {
      throw new HttpError(409, `${name} is set by environment`)
    }

    if (isNil(value)) {
      next.delete(name)
      continue
    }

    next.set(name, { value, source: backend.kind })
  }

  return next
}

interface PersistEntriesParams {
  entries: [SecretName, string | null][]
  backend: SecretBackend
}

async function persistEntries(params: PersistEntriesParams): Promise<void> {
  const { entries, backend } = params

  try {
    for (const [name, value] of entries) {
      await persistEntry({ name, value, backend })
    }
  } catch (error) {
    await recoverFromSaveFailure(error)
  }
}

interface PersistEntryParams {
  name: SecretName
  value: string | null
  backend: SecretBackend
}

async function persistEntry(params: PersistEntryParams): Promise<void> {
  const { name, value, backend } = params

  if (!isNil(value)) {
    await backend.set(name, value)

    return
  }

  if (!state.values.has(name)) {
    return
  }

  await backend.remove(name)
}

async function recoverFromSaveFailure(error: unknown): Promise<never> {
  console.error('[unplatform-ai] secret save failed', error)
  state.loading = null
  state.values.clear()
  await secretsReady()
  notifySecrets()

  throw new HttpError(500, 'Could not save to the keychain')
}

function assertR2Group(values: Map<SecretName, Entry>): void {
  const count = R2_NAMES.filter((name) => {
    return values.has(name)
  }).length

  if (count !== 0 && count !== R2_NAMES.length) {
    throw new HttpError(400, 'R2 needs all four fields')
  }
}
