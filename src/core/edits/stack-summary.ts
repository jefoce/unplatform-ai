import { isNil, maxBy } from 'lodash-es'

import type { EditsSummary, EditStack, EditVersion } from '@/core/schemas/edit-stack'

import { flattenVersionTree } from './version-tree'

/**
 * Changes with every saved mix. Undefined while the sound is the original.
 */
export function soundRevOf(version: EditVersion | undefined): string | undefined {
  if (isNil(version?.sound)) {
    return undefined
  }

  return version.file.split('/').at(-1)
}

/**
 * Shape written into the record file next to the stack on disk.
 */
export function editStackSummary(stack: EditStack): EditsSummary {
  const cover = stack.versions.find((version) => {
    return version.id === stack.coverId
  })

  const count = flattenVersionTree(stack.versions).length
  const newest = maxBy(stack.versions, 'createdAt')

  const summary: EditsSummary = {
    count,
    coverId: stack.coverId,
    hasAlpha: cover?.hasAlpha ?? false,
    lastVersionAt: newest?.createdAt,
  }

  const soundRev = soundRevOf(cover)

  // Stored records are compared with this, so a missing value must not be a key.
  if (!isNil(soundRev)) {
    summary.soundRev = soundRev
  }

  return summary
}
