'use client'

import { useCallback, useRef, useState } from 'react'
import { find, isNil } from 'lodash-es'
import { useSWRConfig } from 'swr'

import { messageOf } from '@/core/errors'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { editStackKey } from '@/lib/api/swr-keys'
import { cancelTool } from '@/lib/api/tools'
import { isVideoItem } from '@/lib/feed/output-items'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import {
  isModelMissing,
  startUpscale,
  type UpscaleRunRequest,
  waitForUpscale,
} from './upscale-action'

interface UpscaleJobsParams {
  requests: UpscaleRunRequest[]
  signal: AbortSignal
  onProgress: (progress: number | null) => void
  onStarted: (ids: string[]) => void
}

async function runUpscaleJobs(params: UpscaleJobsParams): Promise<ToolRecord[]> {
  const { requests, signal, onProgress, onStarted } = params
  const started = await Promise.all(requests.map(startUpscale))

  onStarted(
    started.map((record) => {
      return record.id
    }),
  )

  return Promise.all(
    started.map((record) => {
      return waitForUpscale({ id: record.id, signal, onProgress })
    }),
  )
}

interface UpscaleRefreshParams {
  requests: UpscaleRunRequest[]
  refreshStack: (recordId: string) => Promise<unknown>
}

async function refreshUpscaleResults(params: UpscaleRefreshParams): Promise<void> {
  const { requests, refreshStack } = params

  const isVideo = requests.some((request) => {
    return isVideoItem(request.item)
  })

  if (isVideo) {
    await refreshHistoryFeeds()
  } else {
    await refreshImages()
  }

  const recordIds = [
    ...new Set(
      requests.map((request) => {
        return request.item.recordId
      }),
    ),
  ]

  await Promise.all(
    recordIds.map((recordId) => {
      return refreshStack(recordId)
    }),
  )
}

interface UpscaleJob {
  isRunning: boolean
  progress: number | null
  run: (requests: UpscaleRunRequest[]) => Promise<void>
  cancel: () => Promise<void>
}

function useUpscaleJob(onMissing: (requests: UpscaleRunRequest[]) => void): UpscaleJob {
  const [isRunning, setIsRunning] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const activeIds = useRef<string[]>([])
  const abortRef = useRef<AbortController | null>(null)
  const { mutate } = useSWRConfig()

  const execute = useCallback(
    async (requests: UpscaleRunRequest[]) => {
      if (requests.length === 0) {
        return
      }

      const controller = new AbortController()
      const { signal } = controller

      abortRef.current = controller

      setIsRunning(true)
      setProgress(0)

      try {
        const records = await runUpscaleJobs({
          requests,
          signal,
          onProgress: setProgress,
          onStarted: (ids) => {
            activeIds.current = ids
          },
        })

        await refreshUpscaleResults({
          requests,
          refreshStack: (recordId) => {
            return mutate(editStackKey(recordId))
          },
        })

        if (records.some(isModelMissing)) {
          onMissing(requests)

          return
        }

        const failed = find(records, { status: 'failed' })

        if (!isNil(failed)) {
          toastError(failed.error ?? 'Upscale failed')
        }
      } catch (error) {
        if (!signal.aborted) {
          toastError(messageOf(error, 'Upscale failed'))
        }
      } finally {
        activeIds.current = []
        abortRef.current = null
        setIsRunning(false)
        setProgress(null)
      }
    },
    [mutate, onMissing],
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

export interface UpscaleRunController extends UpscaleJob {
  isDialogOpen: boolean
  dialogModelId: string | null
  openDownload: (modelId: string) => void
  onDialogOpenChange: (isOpen: boolean) => void
  onModelReady: () => void
}

/**
 * Starts upscale jobs and refreshes the matching feed when they finish.
 */
export function useUpscaleRun(): UpscaleRunController {
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [dialogModelId, setDialogModelId] = useState<string | null>(null)
  const pending = useRef<UpscaleRunRequest[] | null>(null)

  const handleMissing = useCallback((requests: UpscaleRunRequest[]) => {
    pending.current = requests
    setDialogModelId(requests[0]?.modelId ?? null)
    setIsDialogOpen(true)
  }, [])

  const openDownload = useCallback((modelId: string) => {
    pending.current = null
    setDialogModelId(modelId)
    setIsDialogOpen(true)
  }, [])

  const job = useUpscaleJob(handleMissing)

  const handleModelReady = useCallback(() => {
    const requests = pending.current

    pending.current = null
    setIsDialogOpen(false)
    setDialogModelId(null)

    if (!isNil(requests)) {
      void job.run(requests)
    }
  }, [job])

  const handleDialogOpenChange = useCallback((isOpen: boolean) => {
    setIsDialogOpen(isOpen)

    if (!isOpen) {
      pending.current = null
      setDialogModelId(null)
    }
  }, [])

  return {
    ...job,
    isDialogOpen,
    dialogModelId,
    openDownload,
    onDialogOpenChange: handleDialogOpenChange,
    onModelReady: handleModelReady,
  }
}
