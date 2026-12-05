'use client'

import { useCallback, useRef, useState } from 'react'
import { isNil } from 'lodash-es'
import { useSWRConfig } from 'swr'

import { messageOf } from '@/core/errors'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { toolKindForRole } from '@/core/tools/tool-catalog'
import { editStackKey } from '@/lib/api/swr-keys'
import { cancelTool } from '@/lib/api/tools'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'
import { notifyToolQueued, toastError } from '@/lib/notify'

import { finishToolRun, type ToolRunOutcome } from './tool-run-finish'

interface ToolWaitParams {
  id: string
  signal: AbortSignal
  onProgress: (progress: number | null) => void
}

interface ToolRunRequestBase {
  item: HistoryItem
}

export interface ToolCompleteParams<Request> {
  outcome: ToolRunOutcome
  records: ToolRecord[]
  requests: Request[]
}

interface ToolRunHandlers<Request extends ToolRunRequestBase> {
  start: (request: Request) => Promise<ToolRecord>
  wait: (params: ToolWaitParams) => Promise<ToolRecord>
  onComplete: (params: ToolCompleteParams<Request>) => void | Promise<void>
  errorText: string
}

export interface ToolRunJob<Request extends ToolRunRequestBase> {
  isRunning: boolean
  progress: number | null
  run: (requests: Request[]) => Promise<void>
  cancel: () => Promise<void>
}

interface WaitRecordsParams {
  records: ToolRecord[]
  signal: AbortSignal
  onProgress: (progress: number | null) => void
  wait: (params: ToolWaitParams) => Promise<ToolRecord>
}

function waitRecords(params: WaitRecordsParams): Promise<ToolRecord[]> {
  const { records, signal, onProgress, wait } = params

  return Promise.all(
    records.map((record) => {
      return wait({ id: record.id, signal, onProgress })
    }),
  )
}

async function refreshRunFeed(item: HistoryItem): Promise<void> {
  if (isVideoItem(item)) {
    await refreshHistoryFeeds()

    return
  }

  await refreshImages()
}

function notifyStartedRun(started: ToolRecord[]): void {
  const record = started[0]

  if (isNil(record)) {
    return
  }

  const toolKind = toolKindForRole(record.role)

  if (!isNil(toolKind)) {
    notifyToolQueued({ kind: toolKind, isDuplicate: false })
  }
}

/**
 * Starts one tool run per request, refreshes the feeds and the version stack,
 * then hands the outcome to the tool.
 */
export function useToolRun<Request extends ToolRunRequestBase>(
  params: ToolRunHandlers<Request>,
): ToolRunJob<Request> {
  const { start, wait, onComplete, errorText } = params
  const [isRunning, setIsRunning] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const activeIds = useRef<string[]>([])
  const abortRef = useRef<AbortController | null>(null)
  const { mutate } = useSWRConfig()

  const execute = useCallback(
    async (requests: Request[]) => {
      const first = requests[0]

      if (isNil(first)) {
        return
      }

      const controller = new AbortController()
      const { signal } = controller

      abortRef.current = controller

      setIsRunning(true)
      setProgress(0)

      try {
        const started: ToolRecord[] = []

        await Promise.all(
          requests.map(async (request) => {
            const record = await start(request)

            started.push(record)
            activeIds.current.push(record.id)

            if (signal.aborted) {
              void cancelTool(record.id)
            }
          }),
        )

        if (signal.aborted) {
          return
        }

        notifyStartedRun(started)

        const records = await waitRecords({
          records: started,
          signal,
          onProgress: setProgress,
          wait,
        })

        await refreshRunFeed(first.item)

        const outcome = await finishToolRun({
          records,
          refreshStack: (recordId) => {
            return mutate(editStackKey(recordId))
          },
        })

        await onComplete({ outcome, records, requests })
      } catch (error) {
        if (!signal.aborted) {
          toastError(messageOf(error, errorText))
        }
      } finally {
        activeIds.current = []
        abortRef.current = null
        setIsRunning(false)
        setProgress(null)
      }
    },
    [errorText, mutate, onComplete, start, wait],
  )

  const cancel = useCallback(async () => {
    abortRef.current?.abort()

    await Promise.all(
      activeIds.current.map((id) => {
        return cancelTool(id)
      }),
    ).catch(() => {
      return null
    })
  }, [])

  return { isRunning, progress, run: execute, cancel }
}
