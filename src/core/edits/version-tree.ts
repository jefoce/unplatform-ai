import { isNil, sortBy } from 'lodash-es'

import { EDIT_TREE_MAX_DEPTH } from '@/core/constants'
import { formatEditVersionLabel } from '@/core/edits/edit-stack-types'
import type { EditsSummary, EditStack, EditVersion } from '@/core/schemas/edit-stack'

export interface EditTreeRow {
  version: EditVersion
  number: number
  depth: number
  indent: number
  fromNumber: number | null
  label: string
}

export interface EditDeleteRules {
  canDelete: boolean
  requiresConfirm: boolean
  childCount: number
}

const ROOT_DEPTH = 1
const INDENT_DEPTH = 2
const BRANCH_INDENT = 1

function byCreatedAt(versions: readonly EditVersion[]): EditVersion[] {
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
 * Children of one version, oldest first.
 */
function childVersions(versions: readonly EditVersion[], parentId: string): EditVersion[] {
  return byCreatedAt(
    versions.filter((version) => {
      return version.parentId === parentId
    }),
  )
}

/**
 * Strip order: the original first, then branches depth first.
 * Depth 3 and deeper flatten to the root with a `from V<n>` note.
 */
export function flattenVersionTree(versions: readonly EditVersion[]): EditTreeRow[] {
  const rows: EditTreeRow[] = []
  const visited = new Set<string>()
  const root = rootVersion(versions)

  if (!isNil(root)) {
    walk({ versions, version: root, depth: ROOT_DEPTH, parentNumber: null, visited, rows })
  }

  const orphans = byCreatedAt(
    versions.filter((version) => {
      return !visited.has(version.id)
    }),
  )

  for (const version of orphans) {
    walk({ versions, version, depth: ROOT_DEPTH, parentNumber: null, visited, rows })
  }

  return rows
}

interface WalkParams {
  versions: readonly EditVersion[]
  version: EditVersion
  depth: number
  parentNumber: number | null
  visited: Set<string>
  rows: EditTreeRow[]
}

function walk(params: WalkParams): void {
  const { versions, version, depth, visited, rows } = params

  if (visited.has(version.id)) {
    return
  }

  const parentNumber = addRow(params)

  for (const child of childVersions(versions, version.id)) {
    walk({ versions, version: child, depth: depth + 1, parentNumber, visited, rows })
  }
}

function addRow(params: WalkParams): number {
  const { version, depth, parentNumber, visited, rows } = params

  visited.add(version.id)

  const number = rows.length + 1
  const isFlat = depth >= EDIT_TREE_MAX_DEPTH
  const indent = depth === INDENT_DEPTH ? BRANCH_INDENT : 0
  const rowIndent = isFlat ? 0 : indent
  const fromNumber = isFlat ? parentNumber : null

  rows.push({
    version,
    number,
    depth,
    indent: rowIndent,
    fromNumber,
    label: formatEditVersionLabel({ number, tool: version.label }),
  })

  return number
}

/**
 * True when a version may become the cover. Failed and running runs may not.
 */
function isCoverable(version: EditVersion): boolean {
  return version.status === 'completed'
}

/**
 * Appends a version, and a successful run takes the cover at once.
 */
export function addEditVersion(stack: EditStack, version: EditVersion): EditStack {
  const versions = [...stack.versions, version]
  let coverId = stack.coverId

  if (isCoverable(version)) {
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
 * Delete rules for one row. The original stays, and children need a confirm.
 */
export function editDeleteRules(stack: EditStack, versionId: string): EditDeleteRules {
  const version = stack.versions.find((entry) => {
    return entry.id === versionId
  })

  if (isNil(version)) {
    return { canDelete: false, requiresConfirm: false, childCount: 0 }
  }

  const childCount = childVersions(stack.versions, version.id).length

  return {
    canDelete: !isNil(version.parentId),
    requiresConfirm: childCount > 0,
    childCount,
  }
}

/**
 * Removes one branch row, reparenting its children to its parent.
 * The original cannot be removed, so null means the caller must not delete.
 */
export function removeEditVersion(stack: EditStack, versionId: string): EditStack | null {
  const rules = editDeleteRules(stack, versionId)

  if (!rules.canDelete) {
    return null
  }

  const removed = stack.versions.find((entry) => {
    return entry.id === versionId
  })

  if (isNil(removed)) {
    return null
  }

  const versions = stack.versions
    .filter((entry) => {
      return entry.id !== versionId
    })
    .map((entry) => {
      if (entry.parentId !== versionId) {
        return entry
      }

      return { ...entry, parentId: removed.parentId }
    })

  let coverId = stack.coverId

  if (stack.coverId === versionId) {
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

/**
 * Shape written into the record file next to the stack on disk.
 */
export function editStackSummary(stack: EditStack): EditsSummary {
  const cover = stack.versions.find((version) => {
    return version.id === stack.coverId
  })

  return {
    count: stack.versions.length,
    coverId: stack.coverId,
    hasAlpha: cover?.hasAlpha ?? false,
  }
}
