import { isNil, maxBy, sortBy } from 'lodash-es'

import { formatEditVersionLabel, FULL_OUTPUT_LABEL } from '@/core/edits/edit-stack-types'
import { fullOutputsByVisibleId, treeParentId } from '@/core/edits/full-output'
import type { EditsSummary, EditStack, EditVersion } from '@/core/schemas/edit-stack'

export interface EditTreeRow {
  version: EditVersion
  number: number
  fromNumber: number | null
  label: string
  isChild: boolean
}

interface TreeEntry {
  version: EditVersion
  isChild: boolean
}

export function byCreatedAt(versions: readonly EditVersion[]): EditVersion[] {
  return sortBy(versions, ['createdAt', 'id'])
}

/**
 * Root is the only version with no parent, earliest one wins.
 */
export function rootVersion(versions: readonly EditVersion[]): EditVersion | null {
  const roots = byCreatedAt(
    versions.filter((version) => {
      return isNil(version.parentId)
    }),
  )

  return roots[0] ?? null
}

/**
 * Every ancestor from the root to the version itself. Stops on a cycle.
 */
export function parentChain(versions: readonly EditVersion[], versionId: string): EditVersion[] {
  const byId = new Map(
    versions.map((version) => {
      return [version.id, version]
    }),
  )

  const chain: EditVersion[] = []
  let current = byId.get(versionId)

  while (!isNil(current) && chain.length <= versions.length) {
    chain.unshift(current)

    if (isNil(current.parentId)) {
      current = undefined
    } else {
      current = byId.get(current.parentId)
    }
  }

  return chain
}

/**
 * Version with this id, or null when it is not in the list.
 */
export function versionById(
  versions: readonly EditVersion[],
  versionId: string,
): EditVersion | null {
  const found = versions.find((version) => {
    return version.id === versionId
  })

  return found ?? null
}

/**
 * Direct parent of one version, or null at the original.
 */
export function parentVersion(
  versions: readonly EditVersion[],
  version: EditVersion,
): EditVersion | null {
  if (isNil(version.parentId)) {
    return null
  }

  return versionById(versions, version.parentId)
}

/**
 * Depth of a version, root is 1. Unknown ids return 0.
 */
export function versionDepth(versions: readonly EditVersion[], versionId: string): number {
  return parentChain(versions, versionId).length
}

/**
 * Strip order: the original first, every visible version by creation time,
 * and each Mask edit's full output right after it with its own number.
 * A row shows `from V<n>` only when its parent is not the row before it,
 * except a run from a raw model output, which always names its parent.
 */
export function flattenVersionTree(versions: readonly EditVersion[]): EditTreeRow[] {
  const sorted = byCreatedAt(versions)
  const root = rootVersion(versions)
  let ordered = sorted

  if (!isNil(root)) {
    ordered = [
      root,
      ...sorted.filter((version) => {
        return version.id !== root.id
      }),
    ]
  }

  const byId = new Map(
    versions.map((version) => {
      return [version.id, version]
    }),
  )

  const outputs = fullOutputsByVisibleId(versions)

  const visible = ordered.filter((version) => {
    return version.hidden !== true
  })

  const entries: TreeEntry[] = []

  for (const version of visible) {
    entries.push({ version, isChild: false })

    const output = outputs.get(version.id)

    if (!isNil(output)) {
      entries.push({ version: output, isChild: true })
    }
  }

  const numberById = new Map(
    entries.map((entry, index) => {
      return [entry.version.id, index + 1]
    }),
  )

  return entries.map((entry, index) => {
    const { version, isChild } = entry
    const parentId = treeParentId({ version, byId, outputs })
    const previous = entries[index - 1]
    let isAfterParent = false
    let parentNumber: number | null = null
    let fromNumber: number | null = null

    if (!isNil(previous)) {
      isAfterParent = previous.version.id === parentId && previous.isChild === false
    }

    if (!isNil(parentId)) {
      parentNumber = numberById.get(parentId) ?? null
    }

    if (isChild === false && isAfterParent === false) {
      fromNumber = parentNumber
    }

    const tool = version.hidden === true ? FULL_OUTPUT_LABEL : version.label

    return {
      version,
      number: index + 1,
      fromNumber,
      label: formatEditVersionLabel({ number: index + 1, tool }),
      isChild,
    }
  })
}

/**
 * Strip number of one version, or null when it is not in the list.
 */
export function versionNumberFor(
  versions: readonly EditVersion[],
  versionId: string,
): number | null {
  const row = flattenVersionTree(versions).find((candidate) => {
    return candidate.version.id === versionId
  })

  return row?.number ?? null
}

/**
 * True when a version may become the cover. Failed and running runs may not.
 */
export function isCoverable(version: EditVersion): boolean {
  return version.status === 'completed'
}

/**
 * Appends a version, and a successful run takes the cover at once.
 */
export function addEditVersion(stack: EditStack, version: EditVersion): EditStack {
  const versions = [...stack.versions, version]
  let coverId = stack.coverId

  if (isCoverable(version) && version.hidden !== true) {
    coverId = version.id
  }

  return { ...stack, versions, coverId }
}

/**
 * Sets any coverable version as cover. A failed row returns null.
 */
export function setEditCover(stack: EditStack, versionId: string): EditStack | null {
  const version = stack.versions.find((entry) => {
    return entry.id === versionId
  })

  if (isNil(version) || !isCoverable(version)) {
    return null
  }

  return { ...stack, coverId: version.id }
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

  return {
    count,
    coverId: stack.coverId,
    hasAlpha: cover?.hasAlpha ?? false,
    lastVersionAt: newest?.createdAt,
  }
}
