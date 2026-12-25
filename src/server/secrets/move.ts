import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import { SECRET_NAMES, type SecretName } from '@/core/secret-names'

import { HttpError } from '../errors'
import { DENIED_LOAD_ERROR } from './access'
import type { SecretBackend } from './types'

type Values = Partial<Record<SecretName, string>>

export interface SecretCopy {
  values: Values

  /** Puts the target back as it was before the copy. */
  undo: () => Promise<void>
}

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

/**
 * Copies every stored key to the target and verifies the copy by reading it back.
 * The source is never changed. A failure puts the target back as it was.
 */
export async function copyStoredSecrets(
  source: SecretBackend,
  target: SecretBackend,
): Promise<SecretCopy> {
  let raw: Values

  try {
    raw = await source.getAll()
  } catch (error) {
    if (source.kind === 'keychain') {
      throw new HttpError(403, DENIED_LOAD_ERROR)
    }

    throw error
  }

  const values = storedValues(raw)
  const targetBefore = storedValues(await target.getAll())
  const touched: SecretName[] = []

  const undo = async () => {
    await cleanupTarget({ target, targetBefore, touched })
  }

  try {
    await writeTarget({ target, targetBefore, oldValues: values, touched })

    const after = storedValues(await target.getAll())

    if (!sameStoredValues(after, values)) {
      throw new HttpError(500, 'Secret storage verification failed')
    }

    return { values, undo }
  } catch (error) {
    await undo()

    if (error instanceof HttpError) {
      throw error
    }

    throw new HttpError(500, 'Could not move keys between storage backends')
  }
}

/**
 * Deletes every key from a store that is no longer in use.
 * Call it only after the other store holds a verified copy and the choice points at it.
 * False when a key may still be there. The read back decides, not the delete result.
 */
export async function clearStoredSecrets(source: SecretBackend): Promise<boolean> {
  for (const name of SECRET_NAMES) {
    try {
      await source.remove(name)
    } catch {
      // The read back below reports what is left.
    }
  }

  try {
    return isEmpty(storedValues(await source.getAll()))
  } catch {
    return false
  }
}
