import 'server-only'

import { isNil } from 'lodash-es'

import { type EditStack, EditStackSchema } from '@/core/schemas/edit-stack'

import { editStackPath, removeEditStackFiles } from '../fs/edit-files'
import { readJson, readJsonStrict, writeJsonAtomic } from '../fs/json-file'
import { isUuid } from '../fs/media-ref'
import { withLock } from '../sync/lock'

export async function readEditStack(recordId: string): Promise<EditStack | null> {
  if (!isUuid(recordId)) {
    return null
  }

  return readJson(editStackPath(recordId), EditStackSchema)
}

/**
 * Reads a stack for a step that would create, replace or give up on one.
 * Null means there is none for sure. A file that is there but cannot be read throws.
 */
export async function readEditStackStrict(recordId: string): Promise<EditStack | null> {
  if (!isUuid(recordId)) {
    return null
  }

  return readJsonStrict(editStackPath(recordId), EditStackSchema)
}

export async function saveEditStack(stack: EditStack): Promise<EditStack> {
  await writeJsonAtomic({ file: editStackPath(stack.recordId), data: stack })

  return stack
}

/**
 * Serializes a read, patch and save for one stack.
 */
export async function updateEditStack(
  recordId: string,
  patch: (stack: EditStack) => EditStack | null,
): Promise<EditStack | null> {
  return withLock(recordId, async () => {
    const current = await readEditStack(recordId)

    if (isNil(current)) {
      return null
    }

    const next = patch(current)

    if (isNil(next)) {
      return null
    }

    return saveEditStack(next)
  })
}

/**
 * Removes the whole stack when its history card is deleted.
 */
export async function deleteEditStack(recordId: string): Promise<void> {
  if (!isUuid(recordId)) {
    return
  }

  await removeEditStackFiles(recordId)
}
