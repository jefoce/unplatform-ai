import { mutate } from 'swr'

import type { GenerationListResult } from '@/core/api/video'

import { EDIT_RUNS_KEY } from './api/swr-keys'
import { createFeedCache, type FeedMutate } from './feed-cache'

export type HistoryFeedMutate = FeedMutate<GenerationListResult>

const cache = createFeedCache<GenerationListResult>()

/** Registers a mounted video feed; the returned function unregisters it. */
export function registerHistoryFeed(mutate: HistoryFeedMutate): () => void {
  return cache.register(mutate)
}

/** Reads every mounted video feed's loaded pages without a refetch. */
export function readHistoryFeedPages(): Promise<GenerationListResult[][]> {
  return cache.read()
}

/** Revalidates every mounted video feed and the edits running on its cards. */
export function refreshHistoryFeeds(): Promise<unknown> {
  return Promise.all([cache.refresh(), mutate(EDIT_RUNS_KEY)])
}

/** Patches every mounted video feed without a refetch. */
export function patchHistoryFeeds(
  update: (pages: GenerationListResult[]) => GenerationListResult[],
): Promise<unknown> {
  return cache.patch(update)
}
