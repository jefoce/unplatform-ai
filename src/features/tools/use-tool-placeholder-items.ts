'use client'

import type { HistoryItem } from '@/lib/feed/output-items'

import { toolPlaceholderItems, type ToolPlaceholderParams } from './tool-placeholder'
import { placeholderRunsKey } from './tool-placeholder-runs'
import { useToolRunStore } from './tool-run'

/**
 * Placeholder items that re-render when a placeholder run joins, leaves or cancels.
 */
export function useToolPlaceholderItems(params: ToolPlaceholderParams): HistoryItem[] {
  useToolRunStore((state) => {
    void state.version

    return placeholderRunsKey()
  })

  return toolPlaceholderItems(params)
}
