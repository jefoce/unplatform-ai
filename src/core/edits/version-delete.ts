import { isNil, sortBy } from 'lodash-es'

import { fullOutputsByVisibleId, removalIds, treeParentId } from '@/core/edits/full-output'
import { rootVersion, versionById } from '@/core/edits/version-tree'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'

interface EditDeleteRules {
  canDelete: boolean
  requiresConfirm: boolean
  childCount: number
}

function isCoverable(version: EditVersion): boolean {
  return version.status === 'completed'
}

function byCreatedAt(versions: readonly EditVersion[]): EditVersion[] {
  return sortBy(versions, ['createdAt', 'id'])
}

/**
 * Delete rules for one row. The original stays. A Mask edit with its full
 * output needs a confirm, a full output child deletes alone.
 */
export function editDeleteRules(stack: EditStack, versionId: string): EditDeleteRules {
  const version = versionById(stack.versions, versionId)

  if (isNil(version)) {
    return { canDelete: false, requiresConfirm: false, childCount: 0 }
  }

  const visibleChildren = stack.versions.filter((child) => {
    return child.parentId === version.id && child.hidden !== true
  })

  let output: EditVersion | undefined

  if (version.hidden !== true) {
    output = fullOutputsByVisibleId(stack.versions).get(version.id)
  }

  let childCount = visibleChildren.length

  if (!isNil(output)) {
    childCount += 1
  }

  return {
    canDelete: !isNil(version.parentId),
    requiresConfirm: childCount > 0,
    childCount,
  }
}

/**
 * Removes one row and its paired full output, reparenting the remaining
 * children to the version masked. The original cannot be removed.
 */
export function removeEditVersion(stack: EditStack, versionId: string): EditStack | null {
  const rules = editDeleteRules(stack, versionId)

  if (!rules.canDelete) {
    return null
  }

  const removed = versionById(stack.versions, versionId)

  if (isNil(removed)) {
    return null
  }

  const ids = removalIds(stack.versions, versionId)

  const byId = new Map(
    stack.versions.map((version) => {
      return [version.id, version]
    }),
  )

  const parentId = treeParentId({
    version: removed,
    byId,
    outputs: fullOutputsByVisibleId(stack.versions),
  })

  const versions = stack.versions
    .filter((entry) => {
      return !ids.has(entry.id)
    })
    .map((entry) => {
      if (isNil(entry.parentId) || !ids.has(entry.parentId)) {
        return entry
      }

      return { ...entry, parentId }
    })

  let coverId = stack.coverId

  if (ids.has(stack.coverId)) {
    coverId = fallbackCoverId(versions)
  }

  return { ...stack, versions, coverId }
}

function fallbackCoverId(versions: readonly EditVersion[]): string {
  const root = rootVersion(versions)

  if (!isNil(root) && isCoverable(root)) {
    return root.id
  }

  const newest = byCreatedAt(
    versions.filter((version) => {
      return isCoverable(version)
    }),
  ).at(-1)

  return newest?.id ?? versions[0]?.id ?? ''
}
