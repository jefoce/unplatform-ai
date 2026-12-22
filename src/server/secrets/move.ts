import 'server-only'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import { SECRET_NAMES, type SecretName } from '@/core/secret-names'

import { HttpError } from '../errors'
import { DENIED_LOAD_ERROR } from './access'
import type { SecretBackend } from './types'

type Values = Partial<Record<SecretName, string>>

function storedValues(raw: Partial<Record<SecretName, string>>): Values {
  const values: Values = {}

  for (const name of SECRET_NAMES) {
    const value = raw[name]

    if (isNonEmptyString(value)) {
      values[name] = value
    }
  }

  return values
}

function sameStoredValues(left: Values, right: Values): boolean {
  return SECRET_NAMES.every((name) => {
    return (left[name] ?? '') === (right[name] ?? '')
  })
}

interface RestoreSourceParams {
  source: SecretBackend
  oldValues: Values
  names: SecretName[]
}

async function restoreSource(params: RestoreSourceParams): Promise<void> {
  const { source, oldValues, names } = params

  for (const name of names) {
    const value = oldValues[name]

    if (!isNonEmptyString(value)) {
      continue
    }

    try {
      await source.set(name, value)
    } catch {
      // Best effort while the original delete error surfaces.
    }
  }
}

interface CleanupTargetParams {
  target: SecretBackend
  targetBefore: Values
  touched: SecretName[]
}

async function cleanupTarget(params: CleanupTargetParams): Promise<void> {
  const { target, targetBefore, touched } = params

  for (const name of touched) {
    const before = targetBefore[name]

    try {
      if (isNil(before)) {
        await target.remove(name)
      } else {
        await target.set(name, before)
      }
    } catch {
      // Best effort while the original move error surfaces.
    }
  }
}

interface TargetWriteParams {
  target: SecretBackend
  targetBefore: Values
  oldValues: Values
  touched: SecretName[]
}

async function writeTarget(params: TargetWriteParams): Promise<void> {
  const { target, targetBefore, oldValues, touched } = params

  for (const name of SECRET_NAMES) {
    const hasBefore = !isNil(targetBefore[name])
    const hasAfter = !isNil(oldValues[name])

    if (hasBefore && !hasAfter) {
      touched.push(name)
      await target.remove(name)
    }
  }

  for (const name of SECRET_NAMES) {
    const value = oldValues[name]

    if (!isNonEmptyString(value)) {
      continue
    }

    touched.push(name)
    await target.set(name, value)
  }
}

interface SourceDeleteParams {
  source: SecretBackend
  oldValues: Values
  deleted: SecretName[]
}

async function deleteSourceEntries(params: SourceDeleteParams): Promise<void> {
  const { source, oldValues, deleted } = params

  for (const name of SECRET_NAMES) {
    if (!isNonEmptyString(oldValues[name])) {
      continue
    }

    deleted.push(name)
    await source.remove(name)
  }
}

/**
 * Copies every stored key to the target, verifies the result, then deletes the source.
 * Any failure restores both sides to the source values and leaves the source untouched.
 */
export async function moveStoredSecrets(
  source: SecretBackend,
  target: SecretBackend,
): Promise<Values> {
  let raw: Partial<Record<SecretName, string>>

  try {
    raw = await source.getAll()
  } catch (error) {
    if (source.kind === 'keychain') {
      throw new HttpError(403, DENIED_LOAD_ERROR)
    }

    throw error
  }

  const oldValues = storedValues(raw)
  const targetBefore = storedValues(await target.getAll())
  const touched: SecretName[] = []
  const deleted: SecretName[] = []

  try {
    await writeTarget({ target, targetBefore, oldValues, touched })

    const after = storedValues(await target.getAll())

    if (!sameStoredValues(after, oldValues)) {
      throw new HttpError(500, 'Secret storage verification failed')
    }

    try {
      await deleteSourceEntries({ source, oldValues, deleted })
    } catch (error) {
      await restoreSource({ source, oldValues, names: deleted })

      throw error
    }

    return oldValues
  } catch (error) {
    await cleanupTarget({ target, targetBefore, touched })

    if (error instanceof HttpError) {
      throw error
    }

    throw new HttpError(500, 'Could not move keys between storage backends')
  }
}
