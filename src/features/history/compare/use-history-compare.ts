'use client'

import { isNil } from 'lodash-es'

import type { HistoryItem } from '@/lib/feed/output-items'

import { useEditStack } from '../details/use-edit-stack'
import { type CompareMode } from './compare-keys'
import { type CompareSelection, compareSelection } from './compare-selection'
import { useHoldCompare } from './use-hold-compare'

interface HistoryCompare {
  mode: CompareMode | null
  selection: CompareSelection | null
}

/**
 * Compare state for one image item, disabled while the stack is missing.
 */
export function useHistoryCompare(item: HistoryItem): HistoryCompare {
  const { stack } = useEditStack(item.recordId, item.versionCount > 0)
  const canCompare = item.status === 'completed' && item.recordKind === 'image' && !isNil(stack)
  const mode = useHoldCompare(canCompare)

  if (isNil(mode) || isNil(stack)) {
    return { mode: null, selection: null }
  }

  return { mode, selection: compareSelection(stack, mode) }
}
