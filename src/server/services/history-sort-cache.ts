import 'server-only'

import { isNil } from 'lodash-es'

import { applyFilters, sortRecords } from '@/core/feed/history-filters'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { HistoryFilters } from '@/core/types'

import { globalState } from '../global-state'

interface SortCache {
  revision: number
  entries: Map<string, GenerationRecord[]>
}

interface SortedHistoryParams {
  records: GenerationRecord[]
  revision: number
  filters: HistoryFilters
}

const cache = globalState<SortCache>('historySortCache', () => {
  return { revision: -1, entries: new Map() }
})

/**
 * Filters and sorts the history once per write counter and filter set.
 * Every page of the same query reuses the same ordered list.
 */
export function sortedHistory(params: SortedHistoryParams): GenerationRecord[] {
  const { records, revision, filters } = params

  if (cache.revision !== revision) {
    cache.revision = revision
    cache.entries.clear()
  }

  const key = JSON.stringify(filters)
  const cached = cache.entries.get(key)

  if (!isNil(cached)) {
    return cached
  }

  const sorted = sortRecords(applyFilters(records, filters))

  cache.entries.set(key, sorted)

  return sorted
}
