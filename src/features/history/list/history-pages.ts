import { isEqual, isNil, omit, uniqBy } from 'lodash-es'

import type { GenerationListResult } from '@/core/api/video'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { favoriteChangedSince } from '@/lib/favorite-epoch'
import { isNewerRecord } from '@/lib/newer-record'

/** Deduped records from every loaded history page. */
export const loadedRecords = (pages?: GenerationListResult[]): GenerationRecord[] => {
  return uniqBy(
    pages?.flatMap((page) => {
      return page.items
    }) ?? [],
    'id',
  )
}

interface PatchPageParams {
  page: GenerationListResult
  byId: Map<string, GenerationRecord>
  activeCount: number
  localActiveCount?: number
  epoch: number
}

/**
 * Zeroes every percent field, keeping queue and wait fields.
 */
function withoutPercent(record: GenerationRecord): GenerationRecord {
  let progress = record.progress
  let submit = record.submit

  if (!isNil(progress)) {
    progress = { ...progress, percent: 0 }
  }

  if (!isNil(submit)) {
    submit = { ...submit, progress: 0 }
  }

  return { ...record, progress, submit }
}

/**
 * Progress lives in the live store, not the card.
 * A tick that only moved a percent must not churn the page.
 */
function isProgressOnlyChange(local: GenerationRecord, polled: GenerationRecord): boolean {
  return isEqual(
    omit(withoutPercent(local), ['updatedAt']),
    omit(withoutPercent(polled), ['updatedAt']),
  )
}

interface RecordNeedsPatchParams {
  item: GenerationRecord
  polled: GenerationRecord | undefined
  epoch: number
}

function recordNeedsPatch(params: RecordNeedsPatchParams): boolean {
  const { item, polled, epoch } = params

  if (isNil(polled) || favoriteChangedSince(item.id, epoch) || isNewerRecord(item, polled)) {
    return false
  }

  return !isProgressOnlyChange(item, polled)
}

/**
 * Replaces matching records in one page.
 * Keeps order, cursors and the polled count.
 */
export function patchPage(params: PatchPageParams): GenerationListResult {
  const { page, byId, activeCount, localActiveCount, epoch } = params

  const canReplace = (id: string): boolean => {
    return !favoriteChangedSince(id, epoch)
  }

  const replacement = (item: GenerationRecord): GenerationRecord | undefined => {
    const polled = byId.get(item.id)

    if (isNil(polled) || !canReplace(item.id)) {
      return undefined
    }

    if (!recordNeedsPatch({ item, polled, epoch })) {
      return undefined
    }

    return polled
  }

  const hasMatch = page.items.some((item) => {
    return !isNil(replacement(item))
  })

  const isSameCount = page.activeCount === activeCount && page.localActiveCount === localActiveCount

  if (!hasMatch && isSameCount) {
    return page
  }

  let items = page.items

  if (hasMatch) {
    items = page.items.map((item) => {
      return replacement(item) ?? item
    })
  }

  return {
    ...page,
    activeCount,
    localActiveCount,
    items,
  }
}

export interface PatchPagesParams {
  pages?: GenerationListResult[]
  byId: Map<string, GenerationRecord>
  activeCount: number
  localActiveCount?: number
  epoch: number
}

/**
 * Applies a poll across loaded pages.
 * Returns the same array when no page changed, so React skips the grid.
 */
export function patchPages(params: PatchPagesParams): GenerationListResult[] | undefined {
  const { pages, byId, activeCount, localActiveCount, epoch } = params

  if (isNil(pages)) {
    return pages
  }

  let didChange = false

  const next = pages.map((page) => {
    const patched = patchPage({ page, byId, activeCount, localActiveCount, epoch })

    if (patched !== page) {
      didChange = true
    }

    return patched
  })

  if (didChange) {
    return next
  }

  return pages
}

interface PollChangesPagesParams {
  records: GenerationRecord[]
  items: GenerationRecord[]
  activeCount: number
  currentActiveCount: number
  epoch: number
}

/**
 * True when a poll would change a loaded page.
 * A progress-only tick skips mutate so the feed stays quiet.
 */
export function pollChangesPages(params: PollChangesPagesParams): boolean {
  const { records, items, activeCount, currentActiveCount, epoch } = params

  if (activeCount !== currentActiveCount) {
    return true
  }

  const localById = new Map(
    records.map((record) => {
      return [record.id, record]
    }),
  )

  return items.some((polled) => {
    const item = localById.get(polled.id)

    if (isNil(item)) {
      return true
    }

    return recordNeedsPatch({ item, polled, epoch })
  })
}

interface FavoriteFromHistoryPagesParams {
  pages: GenerationListResult[]
  recordId: string
}

/** First favorite for a record across loaded pages, undefined when absent. */
export function favoriteFromHistoryPages(
  params: FavoriteFromHistoryPagesParams,
): boolean | undefined {
  const { pages, recordId } = params

  for (const page of pages) {
    const record = page.items.find((item) => {
      return item.id === recordId
    })

    if (!isNil(record)) {
      return record.favorite
    }
  }

  return undefined
}

interface PatchHistoryFavoriteParams {
  pages: GenerationListResult[]
  recordId: string
  isFavorite: boolean
}

/** Sets one record favorite in loaded pages, without a refetch. */
export function patchHistoryFavorite(params: PatchHistoryFavoriteParams): GenerationListResult[] {
  const { pages, recordId, isFavorite } = params

  return pages.map((page) => {
    let isChanged = false

    const items = page.items.map((item) => {
      if (item.id !== recordId || item.favorite === isFavorite) {
        return item
      }

      isChanged = true

      return { ...item, favorite: isFavorite }
    })

    if (!isChanged) {
      return page
    }

    return { ...page, items }
  })
}
