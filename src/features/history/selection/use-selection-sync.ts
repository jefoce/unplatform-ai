'use client'

import { useEffect, useMemo } from 'react'

import type { HistoryItem } from '@/lib/feed/output-items'

import { useSelectionStore } from './selection-store'

/**
 * Keeps the selection order and prunes ids that left the visible items.
 * The inactive feed stays mounted, so only the active feed may own the selection.
 */
export function useSelectionSync(items: HistoryItem[], isActive: boolean): void {
  const order = useMemo(() => {
    return items
      .filter((item) => {
        return item.canSelect
      })
      .map((item) => {
        return item.id
      })
  }, [items])

  const viewOrder = useMemo(() => {
    return items.map((item) => {
      return item.id
    })
  }, [items])

  useEffect(() => {
    if (!isActive) {
      return
    }

    useSelectionStore.getState().setOrder(order)
  }, [isActive, order])

  useEffect(() => {
    if (!isActive) {
      return
    }

    useSelectionStore.getState().prune(new Set(viewOrder))
  }, [isActive, viewOrder])
}
