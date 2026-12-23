'use client'

import { useEffect, useRef } from 'react'
import { isEmpty, pick, uniq } from 'lodash-es'

import { type GenerationListResult } from '@/core/api/video'
import { HIDDEN_POLL_MS, HISTORY_POLL_MS } from '@/core/constants'
import { isPreviewPending } from '@/core/feed/preview-pending'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { scaled } from '@/core/time-scale'
import { isGenerationActiveStatus } from '@/core/types'
import { fetchGenerationsByIds } from '@/lib/api/generations'
import { currentFavoriteEpoch } from '@/lib/favorite-epoch'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'

import { patchPages, pollChangesPages } from './history-pages'
import { syncLiveProgress } from './live-progress-store'

interface HistoryPagesMutator {
  (
    updater: (pages?: GenerationListResult[]) => GenerationListResult[] | undefined,
    shouldRevalidate: boolean,
  ): Promise<GenerationListResult[] | undefined>
}

const COUNT_FIELDS = ['activeCount', 'localActiveCount'] as const

interface HistoryPollParams {
  activeCount: number
  records: GenerationRecord[]
  mutate: HistoryPagesMutator
}

function pollIds(records: GenerationRecord[]): string[] {
  return uniq(
    records
      .filter((record) => {
        return isGenerationActiveStatus(record.status) || isPreviewPending(record)
      })
      .map((record) => {
        return record.id
      }),
  )
}

function shouldSkipTick(isForced: boolean, lastRunAt: number): boolean {
  return !isForced && document.hidden && Date.now() - lastRunAt < HIDDEN_POLL_MS
}

interface PollState {
  isRunning: boolean
  lastRevalidateAt: number
}

/** Revalidates the loaded pages when an active count has no loaded active id. */
async function revalidateIdleCount(state: PollState): Promise<void> {
  if (Date.now() - state.lastRevalidateAt < HISTORY_POLL_MS * 3) {
    return
  }

  state.lastRevalidateAt = Date.now()
  state.isRunning = true

  try {
    await refreshHistoryFeeds()
  } catch {
    // Next tick retries, polling does not surface transient errors.
  } finally {
    state.isRunning = false
  }
}

/** One ids request per tick while any loaded record is active. */
export function useHistoryPoll(params: HistoryPollParams): void {
  const { activeCount, records, mutate } = params
  const recordsRef = useRef(records)

  const hasPreviewPending = records.some((record) => {
    return isPreviewPending(record)
  })

  useEffect(() => {
    recordsRef.current = records
  }, [records])

  useEffect(() => {
    if (activeCount <= 0 && !hasPreviewPending) {
      return
    }

    let isStopped = false
    let lastRunAt = 0
    const state: PollState = { isRunning: false, lastRevalidateAt: Date.now() }

    const tick = async (isForced = false) => {
      if (state.isRunning || shouldSkipTick(isForced, lastRunAt)) {
        return
      }

      lastRunAt = Date.now()
      const ids = pollIds(recordsRef.current)

      if (isEmpty(ids)) {
        await revalidateIdleCount(state)

        return
      }

      state.isRunning = true
      const epoch = currentFavoriteEpoch()

      try {
        const result = await fetchGenerationsByIds(ids)

        if (isStopped) {
          return
        }

        syncLiveProgress(result.items)

        if (result.items.length < ids.length) {
          void refreshHistoryFeeds()
        } // some ids no longer exist

        if (isEmpty(result.items)) {
          return
        }

        const shouldPatch = pollChangesPages({
          records: recordsRef.current,
          items: result.items,
          activeCount: result.activeCount,
          currentActiveCount: activeCount,
          epoch,
        })

        if (!shouldPatch) {
          return
        }

        const byId = new Map(
          result.items.map((record) => {
            return [record.id, record]
          }),
        )

        await mutate((pages) => {
          return patchPages({ ...pick(result, COUNT_FIELDS), pages, byId, epoch })
        }, false)
      } catch {
        // Next tick retries, polling does not surface transient errors.
      } finally {
        state.isRunning = false
      }
    }

    const onVisible = () => {
      if (!document.hidden) {
        void tick(true)
      }
    }

    void tick()

    const timer = window.setInterval(() => {
      return void tick()
    }, scaled(HISTORY_POLL_MS))

    document.addEventListener('visibilitychange', onVisible)

    return () => {
      isStopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [activeCount, hasPreviewPending, mutate])
}
