import 'server-only'

import { isNil } from 'lodash-es'

import { HISTORY_SORT_CACHE_MAX } from '@/core/constants'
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
    // A map keeps insertion order, so the first key is the one used longest ago.
    cache.entries.delete(key)
    cache.entries.set(key, cached)

    return cached
  }

  const sorted = sortRecords(applyFilters(records, filters))

  cache.entries.set(key, sorted)

  const [oldest] = cache.entries.keys()

  if (cache.entries.size > HISTORY_SORT_CACHE_MAX && !isNil(oldest)) {
    cache.entries.delete(oldest)
  }

  return sorted
}
