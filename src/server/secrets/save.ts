import 'server-only'

import { isNil } from 'lodash-es'

import { R2_NAMES, type SecretName } from '@/core/secret-names'

import { HttpError } from '../errors'
import { writeSecretsOwned } from '../settings/store'
import { withLock } from '../sync/lock'
import { FILE_STORAGE_REQUIRED_MESSAGE } from './access'
import { secretsReadyForWrite } from './load'
import { type Entry, notifySecrets, state } from './state'
import type { SecretBackend } from './types'

/**
 * Sync read from memory. Use this instead of reading process.env directly.
 */
export function getSecret(name: SecretName): string | null {
  return state.values.get(name)?.value ?? null
}

type SecretChanges = Partial<Record<SecretName, string | null>>

/** The reason for a change went away while it waited for the storage. Nothing was written. */
export class ChangeDroppedError extends HttpError {
  constructor() {
    super(409, 'The keys changed in the meantime, so nothing was saved.')
  }
}

/**
 * Applies changes at once (null removes). Env keys are read-only.
 * `isWanted` is asked right before the first write, after any wait for the lock or the keychain.
 */
export async function setSecrets(changes: SecretChanges, isWanted?: () => boolean): Promise<void> {
  await withLock('secrets', () => {
    return applySecrets(changes, isWanted)
  })
}

/** Resolves once every save that was already running or waiting is through. */
export async function secretsSettled(): Promise<void> {
  await withLock('secrets', () => {
    return Promise.resolve()
  })
}

async function applySecrets(changes: SecretChanges, isWanted?: () => boolean): Promise<void> {
  await secretsReadyForWrite()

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

  if (isWanted?.() === false) {
    throw new ChangeDroppedError()
  }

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
    recoverFromSaveFailure(error)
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

function recoverFromSaveFailure(error: unknown): never {
  console.error('[unplatform-ai] secret save failed', error)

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
