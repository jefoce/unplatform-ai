import { isNil } from 'lodash-es'

import {
  type EditTreeRow,
  flattenVersionTree,
  parentVersion,
  rootVersion,
  versionById,
} from '@/core/edits/version-tree'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'

import type { CompareMode } from './compare-keys'

export interface CompareSelection {
  current: EditVersion
  compare: EditVersion
  currentLabel: string
  compareLabel: string
}

interface LabelOfParams {
  rows: EditTreeRow[]
  versionId: string
}

function labelOf(params: LabelOfParams): string {
  const { rows, versionId } = params

  const row = rows.find((entry) => {
    return entry.version.id === versionId
  })

  return row?.label ?? ''
}

/**
 * Current cover against its parent, or against V1 when `mode` is root.
 */
export function compareSelection(stack: EditStack, mode: CompareMode): CompareSelection | null {
  const rows = flattenVersionTree(stack.versions)
  const current = versionById(stack.versions, stack.coverId) ?? rootVersion(stack.versions)

  if (isNil(current) || current.status !== 'completed') {
    return null
  }

  let target: EditVersion | null

  if (mode === 'root') {
    target = rootVersion(stack.versions)
  } else {
    target = parentVersion(stack.versions, current)
  }

  if (isNil(target) || target.id === current.id || target.status !== 'completed') {
    return null
  }

  return {
    current,
    compare: target,
    currentLabel: labelOf({ rows, versionId: current.id }),
    compareLabel: labelOf({ rows, versionId: target.id }),
  }
}
