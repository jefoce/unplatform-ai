import { isNil } from 'lodash-es'

import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'

/**
 * The version a mask request names. An exact id wins. A tool id opens only when
 * it names one version, or the cover, never the first of several shared versions.
 */
export function versionForTarget(
  stack: EditStack | null,
  versionId: string | null,
): EditVersion | undefined {
  if (isNil(stack) || isNil(versionId)) {
    return undefined
  }

  const exact = stack.versions.find((entry) => {
    return entry.id === versionId
  })

  if (!isNil(exact)) {
    return exact
  }

  const matches = stack.versions.filter((entry) => {
    return entry.toolId === versionId
  })

  const cover = matches.find((entry) => {
    return entry.id === stack.coverId
  })

  const single = matches.length === 1 ? matches[0] : undefined

  return cover ?? single
}
