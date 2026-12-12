'use client'

import { useEffect } from 'react'

import type { HistoryItem } from '@/lib/feed/output-items'

import { useSelectionStore } from '../selection/selection-store'
import { useSelectionSync } from '../selection/use-selection-sync'
import type { HistoryView } from './view-store'

interface UseFeedSelectionParams {
  items: HistoryItem[]
  isActive: boolean
  view: HistoryView
  filters: object
}

/**
 * Selection for the active feed only. The inactive feed stays mounted.
 * Returns true while the active feed holds a selection.
 */
export function useFeedSelection(params: UseFeedSelectionParams): boolean {
  const { items, isActive, view, filters } = params

  useSelectionSync(items, isActive)

  useEffect(() => {
    if (!isActive) {
      return
    }

    useSelectionStore.getState().clear()
  }, [isActive, view, filters])

  return useSelectionStore((state) => {
    return isActive && state.ids.size > 0
  })
}
