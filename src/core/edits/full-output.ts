import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'

/**
 * A hidden version is the raw model output of a Mask edit.
 */
function isFullOutput(version: EditVersion): boolean {
  return version.hidden === true
}

/**
 * Hidden full output paired with the visible Mask edit that owns it.
 * New stacks store it as the edit's child. Legacy stacks store it as its
 * parent or as a sibling with the same generation, both mapped for display.
 */
export function fullOutputsByVisibleId(versions: readonly EditVersion[]): Map<string, EditVersion> {
  const pairs = new Map<string, EditVersion>()

  const visible = versions.filter((version) => {
    return !isFullOutput(version)
  })

  const hidden = versions.filter((version) => {
    return isFullOutput(version)
  })

  for (const output of hidden) {
    const byGeneration = visible.find((version) => {
      return !isNil(output.generationId) && version.generationId === output.generationId
    })

    if (!isNil(byGeneration)) {
      pairs.set(byGeneration.id, output)

      continue
    }

    const byParent = visible.find((version) => {
      return version.parentId === output.id
    })

    if (!isNil(byParent)) {
      pairs.set(byParent.id, output)
    }
  }

  return pairs
}

/**
 * Parent the row actually descends from. A legacy hidden parent is the child
 * of the Mask edit, so the version masked is the hidden output's parent.
 */
export function displayParentId(
  version: EditVersion,
  byId: ReadonlyMap<string, EditVersion>,
): string | null {
  let parent: EditVersion | null = null

  if (!isNil(version.parentId)) {
    parent = byId.get(version.parentId) ?? null
  }

  if (!isNil(parent) && isFullOutput(parent)) {
    return parent.parentId
  }

  return version.parentId
}

/**
 * Ids a delete removes: the row itself plus its paired full output.
 */
export function removalIds(versions: readonly EditVersion[], versionId: string): Set<string> {
  const ids = new Set<string>([versionId])

  const removed = versions.find((version) => {
    return version.id === versionId
  })

  if (isNil(removed) || isFullOutput(removed)) {
    return ids
  }

  const output = fullOutputsByVisibleId(versions).get(versionId)

  if (!isNil(output)) {
    ids.add(output.id)
  }

  let parent: EditVersion | undefined

  if (!isNil(removed.parentId)) {
    parent = versions.find((version) => {
      return version.id === removed.parentId
    })
  }

  if (!isNil(parent) && isFullOutput(parent)) {
    ids.add(parent.id)
  }

  return ids
}

/**
 * Versions a delete removes, for file and generation cleanup.
 */
export function versionsRemovedBy(
  versions: readonly EditVersion[],
  versionId: string,
): EditVersion[] {
  const ids = removalIds(versions, versionId)

  return versions.filter((version) => {
    return ids.has(version.id)
  })
}
