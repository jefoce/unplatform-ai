import 'server-only'

import { isNil } from 'lodash-es'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'

import { readEditStack, saveEditStack, updateEditStack } from '../repos/edit-stacks'
import { withLock } from '../sync/lock'
import { syncRecordEditSummary } from './record-summary'

export interface AppendEditVersionParams {
  recordId: string
  root: EditVersion | null
  version: EditVersion
  parentId?: string | null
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

  return { recordId: stack.recordId, coverId: next.id, versions: [...stack.versions, next] }
}

async function createStack(params: AppendEditVersionParams): Promise<void> {
  const { recordId, root, version, parentId } = params

  await withLock(recordId, async () => {
    const existing = await readEditStack(recordId)

    if (!isNil(existing)) {
      await saveEditStack(appendToStack({ stack: existing, version, parentId }))

      return
    }

    if (isNil(root)) {
      throw new Error(`No edit stack for ${recordId}`)
    }

    const next: EditVersion = { ...version, parentId: parentId ?? root.id }

    await saveEditStack({
      recordId,
      coverId: next.id,
      versions: [root, next],
    })
  })
}

/**
 * Appends one version to the record stack and syncs the record summary.
 * The first append seeds the stack with `root` when it is missing.
 */
export async function appendEditVersion(params: AppendEditVersionParams): Promise<void> {
  const { recordId, version, parentId } = params

  const saved = await updateEditStack(recordId, (stack) => {
    return appendToStack({ stack, version, parentId })
  })

  if (isNil(saved)) {
    await createStack(params)
  }

  await syncRecordEditSummary(recordId)
}
