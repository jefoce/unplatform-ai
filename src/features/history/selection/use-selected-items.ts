'use client'

import { isNil } from 'lodash-es'

import type { HistoryItem } from '@/lib/feed/output-items'

interface SelectedItemsResult {
  selectedItems: HistoryItem[]
  byId: Map<string, HistoryItem>
}

/** Selected items plus the id lookup the batch bar needs. */
export function useSelectedItems(
  items: HistoryItem[],
  ids: ReadonlySet<string>,
): SelectedItemsResult {
  const byId = new Map(
    items.map((item) => {
      return [item.id, item]
    }),
  )

  const selectedItems = [...ids].flatMap((id) => {
    const item = byId.get(id)

    if (isNil(item)) {
      return []
    }

    return [item]
  })

  return { selectedItems, byId }
}
