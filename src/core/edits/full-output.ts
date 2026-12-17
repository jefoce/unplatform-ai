import { isNil } from 'lodash-es'

import type { EditVersion } from '@/core/schemas/edit-stack'

export interface TreeParentParams {
  version: EditVersion
  byId: ReadonlyMap<string, EditVersion>
  outputs: ReadonlyMap<string, EditVersion>
}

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
 * Parent the row descends from. Legacy stacks store the hidden output as the
 * Mask edit's parent, so the visible edit descends from the hidden's parent.
 * A later run whose parent is a real raw model output keeps that output.
 */
export function treeParentId(params: TreeParentParams): string | null {
  const { version, byId, outputs } = params

  if (isNil(version.parentId)) {
    return null
  }

  const parent = byId.get(version.parentId) ?? null

  if (isNil(parent) || !isFullOutput(parent)) {
    return version.parentId
  }

  const paired = outputs.get(version.id)

  if (!isNil(paired) && paired.id === parent.id) {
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
