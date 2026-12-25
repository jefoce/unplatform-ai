'use client'

import { useEffect, useRef } from 'react'
import { compact, isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'
import useSWR, { mutate } from 'swr'

import type { GenerationListResult } from '@/core/api/video'
import { HISTORY_POLL_MS } from '@/core/constants'
import type { AttachedTo } from '@/core/schemas/attached-to'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { scaled } from '@/core/time-scale'
import { isFailedEditRun } from '@/core/video-edit/edit-runs'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { refreshCredits } from '@/lib/api/credits'
import { getEditStack } from '@/lib/api/edits'
import { fetchGenerationsByIds } from '@/lib/api/generations'
import { EDIT_RUNS_KEY, editStackKey } from '@/lib/api/swr-keys'
import { fetcher } from '@/lib/fetcher'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { openRecordAtVersion } from '@/lib/open-record-at-version'

import { recordVideoOutcome } from '../status/record-outcomes'
import { notifyFailure } from '../status/use-job-notifications'
import { useEditRunStore } from './edit-run-store'
import { editRunView } from './edit-run-view'

async function versionIdOf(record: GenerationRecord, target: AttachedTo): Promise<string | null> {
  const stack = await getEditStack(target.recordId).catch(() => {
    return null
  })

  if (isNil(stack)) {
    return null
  }

  // Seed the details cache, so the toast opens on the version it names.
  await mutate(editStackKey(target.recordId), stack, { revalidate: false })

  return (
    stack.versions.find((version) => {
      return version.generationId === record.id
    })?.id ?? null
  )
}

function announceReady(target: AttachedTo, versionId: string): void {
  toast.success('Edit ready', {
    action: {
      label: 'Open',
      onClick: () => {
        setWorkspaceTab('video')
        openRecordAtVersion({ recordId: target.recordId, versionId, kind: 'video' })
      },
    },
  })
}

/**
 * Settles one run that left the list: finished, or cancelled and gone.
 */
async function settleRun(id: string): Promise<void> {
  const { items } = await fetchGenerationsByIds([id])
  const [record] = items

  if (record?.status !== 'completed') {
    return
  }

  recordVideoOutcome(record)

  if (isNil(record.attachedTo)) {
    toast.success('Edit saved as a new item', { description: 'Its video was deleted.' })

    return
  }

  const versionId = await versionIdOf(record, record.attachedTo)

  if (!isNil(versionId)) {
    announceReady(record.attachedTo, versionId)
  }
}

function announceFailures(before: readonly GenerationRecord[], items: GenerationRecord[]): void {
  for (const record of items) {
    const previous = before.find((run) => {
      return run.id === record.id
    })

    if (isNil(previous) || isFailedEditRun(previous) || !isFailedEditRun(record)) {
      continue
    }

    recordVideoOutcome(record)

    notifyFailure({
      kind: 'video',
      status: record.status,
      description: record.error ?? record.input.prompt,
      subject: 'Edit failed',
    })
  }
}

function goneIds(before: readonly GenerationRecord[], items: GenerationRecord[]): string[] {
  const listed = new Set(
    items.map((item) => {
      return item.id
    }),
  )

  return before
    .filter((run) => {
      return !listed.has(run.id)
    })
    .map((run) => {
      return run.id
    })
}

/**
 * Follows the edits of other videos. They have no card of their own, so their progress,
 * result and failure all show on the video they change. The list comes from the server,
 * which keeps it right after a restart.
 */
export function useEditRunWatch(activeCount: number): void {
  const previous = useRef<GenerationRecord[] | null>(null)

  const setRuns = useEditRunStore((state) => {
    return state.setRuns
  })

  const { data } = useSWR<GenerationListResult>(EDIT_RUNS_KEY, fetcher, {
    refreshInterval: (latest) => {
      const hasActive = latest?.items.some((run) => {
        return !isFailedEditRun(run)
      })

      if (hasActive === true || activeCount > 0) {
        return scaled(HISTORY_POLL_MS)
      }

      return 0
    },
  })

  useEffect(() => {
    if (isNil(data)) {
      return
    }

    setRuns(compact(data.items.map(editRunView)))

    const before = previous.current ?? []

    previous.current = data.items
    announceFailures(before, data.items)

    const gone = goneIds(before, data.items)

    if (isEmpty(gone)) {
      return
    }

    void Promise.all(gone.map(settleRun))
      .then(() => {
        return Promise.all([refreshHistoryFeeds(), refreshCredits(true)])
      })
      .catch(() => {
        // The next change of the feed shows the result.
      })
  }, [data, setRuns])
}
