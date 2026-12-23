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

interface PairOutputParams {
  output: EditVersion
  visible: readonly EditVersion[]
  visibleById: ReadonlyMap<string, EditVersion>
  pairs: Map<string, EditVersion>
}

function pairOutputByParentId(params: PairOutputParams): boolean {
  const { output, visible, visibleById, pairs } = params

  const parent = visible.find((version) => {
    const isGenerationMatch =
      isNil(output.generationId) || version.generationId === output.generationId

    return !pairs.has(version.id) && version.parentId === output.id && isGenerationMatch
  })

  if (!isNil(parent)) {
    pairs.set(parent.id, output)

    return true
  }

  if (isNil(output.parentId)) {
    return false
  }

  const child = visibleById.get(output.parentId)

  if (
    isNil(child) ||
    pairs.has(child.id) ||
    isNil(output.generationId) ||
    child.generationId !== output.generationId
  ) {
    return false
  }

  pairs.set(child.id, output)

  return true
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

  const visibleById = new Map(
    visible.map((version) => {
      return [version.id, version]
    }),
  )

  const hidden = versions.filter((version) => {
    return isFullOutput(version)
  })

  const pairedOutputs = new Set<string>()

  for (const output of hidden) {
    if (pairOutputByParentId({ output, visible, visibleById, pairs })) {
      pairedOutputs.add(output.id)
    }
  }

  // Legacy siblings share one generation. Only a lone candidate can pair.
  for (const output of hidden) {
    if (pairedOutputs.has(output.id) || isNil(output.generationId)) {
      continue
    }

    const candidates = visible.filter((version) => {
      return version.generationId === output.generationId
    })

    const candidate = candidates[0]

    if (candidates.length !== 1 || isNil(candidate) || pairs.has(candidate.id)) {
      continue
    }

    pairs.set(candidate.id, output)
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

  const pairs = fullOutputsByVisibleId(versions)
  const output = pairs.get(versionId)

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
    const isPairedElsewhere = Array.from(pairs).some(([visibleId, paired]) => {
      return visibleId !== versionId && paired.id === parent.id
    })

    if (!isPairedElsewhere) {
      ids.add(parent.id)
    }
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
