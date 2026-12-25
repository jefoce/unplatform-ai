import 'server-only'

import { isNil } from 'lodash-es'

import { isCoverable } from '@/core/edits/version-tree'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'

import { removeEditStackFiles } from '../fs/edit-files'
import { readEditStackStrict, saveEditStack, updateEditStack } from '../repos/edit-stacks'
import { loadGenerationStrict } from '../repos/generations'
import { loadImageStrict } from '../repos/images'
import { withLock } from '../sync/lock'
import { syncRecordEditSummary } from './record-summary'

export interface AppendEditVersionParams {
  recordId: string
  root: EditVersion | null
  version: EditVersion
  parentId?: string | null
  signal?: AbortSignal
}

interface AppendToStackParams {
  stack: EditStack
  version: EditVersion
  parentId: string | null | undefined
}

function appendToStack(params: AppendToStackParams): EditStack {
  const { stack, version, parentId } = params

  const isKnownParent =
    !isNil(parentId) &&
    stack.versions.some((entry) => {
      return entry.id === parentId
    })

  const parent = isKnownParent ? parentId : stack.coverId
  const next: EditVersion = { ...version, parentId: parent }

  const canTakeCover = isCoverable(next) && next.hidden !== true
  const coverId = canTakeCover ? next.id : stack.coverId

  return { recordId: stack.recordId, coverId, versions: [...stack.versions, next] }
}

async function createStack(params: AppendEditVersionParams): Promise<void> {
  const { recordId, root, version, parentId, signal } = params

  await withLock(recordId, async () => {
    signal?.throwIfAborted()

    // A list that cannot be read must never be replaced by a new one.
    const existing = await readEditStackStrict(recordId)

    if (!isNil(existing)) {
      await saveEditStack(appendToStack({ stack: existing, version, parentId }))

      return
    }

    const [generation, image] = await Promise.all([
      loadGenerationStrict(recordId),
      loadImageStrict(recordId),
    ])

    if (isNil(generation) && isNil(image)) {
      // The record was deleted while the tool ran. Drop its copied files.
      await removeEditStackFiles(recordId)

      throw new Error(`No edit stack for ${recordId}`)
    }

    if (isNil(root)) {
      throw new Error(`No edit stack for ${recordId}`)
    }

    const next: EditVersion = { ...version, parentId: parentId ?? root.id }

    const canTakeCover = isCoverable(next) && next.hidden !== true
    const coverId = canTakeCover ? next.id : root.id

    await saveEditStack({
      recordId,
      coverId,
      versions: [root, next],
    })
  })
}

/**
 * Appends one version to the record stack and syncs the record summary.
 * The first append seeds the stack with `root` when it is missing.
 */
export async function appendEditVersion(params: AppendEditVersionParams): Promise<void> {
  const { recordId, version, parentId, signal } = params

  signal?.throwIfAborted()

  const saved = await updateEditStack(recordId, (stack) => {
    signal?.throwIfAborted()

    return appendToStack({ stack, version, parentId })
  })

  if (isNil(saved)) {
    await createStack(params)
  }

  await syncRecordEditSummary(recordId)
}
