'use client'

import { useCallback, useRef, useState } from 'react'
import { find, isNil } from 'lodash-es'
import { useSWRConfig } from 'swr'

import { messageOf } from '@/core/errors'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import { editStackKey } from '@/lib/api/swr-keys'
import { cancelTool } from '@/lib/api/tools'
import { isVideoItem } from '@/lib/feed/output-items'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import {
  isMattingDone,
  isMattingModelMissing,
  type MattingRunRequest,
  startRemoveBackground,
  waitForRemoveBackground,
} from './matting-action'
import { finishToolRun } from './tool-run-finish'
import { useMattingDialog } from './use-matting-dialog'
import { useMattingEdge } from './use-matting-edge'

interface ApplyMattingEdgeParams {
  recordId: string
  versionId: string
  edge: ToolEdgeMode
}

interface MattingJobsParams {
  requests: MattingRunRequest[]
  signal: AbortSignal
  onProgress: (progress: number | null) => void
  onStarted: (ids: string[]) => void
}

async function runMattingJobs(params: MattingJobsParams): Promise<ToolRecord[]> {
  const { requests, signal, onProgress, onStarted } = params
  const started = await Promise.all(requests.map(startRemoveBackground))

  onStarted(
    started.map((record) => {
      return record.id
    }),
  )

  return Promise.all(
    started.map((record) => {
      return waitForRemoveBackground({ id: record.id, signal, onProgress })
    }),
  )
}

async function cancelJobs(controller: AbortController | null, ids: string[]): Promise<void> {
  controller?.abort()

  await Promise.all(ids.map(cancelTool)).catch(() => {
    return null
  })
}

interface SettleMattingRunParams {
  records: ToolRecord[]
  requests: MattingRunRequest[]
  refreshStack: (recordId: string) => Promise<unknown>
}

async function settleMattingRun(params: SettleMattingRunParams): Promise<string | null> {
  const { records, requests, refreshStack } = params

  const isVideo = requests.some((request) => {
    return isVideoItem(request.item)
  })

  if (isVideo) {
    await refreshHistoryFeeds()
  } else {
    await refreshImages()
  }

  const outcome = await finishToolRun({ records, refreshStack })

  return outcome.versionId
}

interface ProcessMattingParams {
  records: ToolRecord[]
  requests: MattingRunRequest[]
  openDialog: (requests: MattingRunRequest[]) => void
  refreshStack: (recordId: string) => Promise<unknown>
}

async function processMattingRecords(params: ProcessMattingParams): Promise<string | null> {
  const { records, requests, openDialog, refreshStack } = params

  if (records.some(isMattingModelMissing)) {
    openDialog(requests)

    return null
  }

  const failed = find(records, (record) => {
    return !isMattingDone(record)
  })

  if (!isNil(failed)) {
    toastError(failed.error ?? 'Background removal failed')

    return null
  }

  return settleMattingRun({ records, requests, refreshStack })
}

interface MattingJob {
  isRunning: boolean
  progress: number | null
  versionId: string | null
  edge: ToolEdgeMode
  stamp: number
  setEdge: (edge: ToolEdgeMode) => void
  run: (requests: MattingRunRequest[]) => Promise<void>
  cancel: () => Promise<void>
  applyEdge: (params: ApplyMattingEdgeParams) => Promise<void>
  reset: () => void
}

function useMattingJob(openDialog: (requests: MattingRunRequest[]) => void): MattingJob {
  const [isRunning, setIsRunning] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [versionId, setVersionId] = useState<string | null>(null)
  const activeIds = useRef<string[]>([])
  const abortRef = useRef<AbortController | null>(null)
  const { mutate } = useSWRConfig()
  const { edge, stamp, setEdge, applyEdge, resetEdge } = useMattingEdge()

  const reset = useCallback(() => {
    setVersionId(null)
    setProgress(null)
    setEdge('soft')
    resetEdge()
  }, [resetEdge, setEdge])

  const execute = useCallback(
    async (requests: MattingRunRequest[]) => {
      const first = requests[0]

      if (isNil(first)) {
        return
      }

      const controller = new AbortController()
      const { signal } = controller

      abortRef.current = controller

      reset()
      setEdge(first.edge)
      setIsRunning(true)
      setProgress(0)

      try {
        const records = await runMattingJobs({
          requests,
          signal,
          onProgress: setProgress,
          onStarted: (ids) => {
            activeIds.current = ids
          },
        })

        const nextVersionId = await processMattingRecords({
          records,
          requests,
          openDialog,
          refreshStack: (recordId) => {
            return mutate(editStackKey(recordId))
          },
        })

        if (requests.length === 1) {
          setVersionId(nextVersionId)
        }
      } catch (error) {
        if (!signal.aborted) {
          toastError(messageOf(error, 'Background removal failed'))
        }
      } finally {
        activeIds.current = []
        abortRef.current = null
        setIsRunning(false)
        setProgress(null)
      }
    },
    [mutate, openDialog, reset, setEdge],
  )

  const cancel = useCallback(async () => {
    await cancelJobs(abortRef.current, activeIds.current)
  }, [])

  return {
    isRunning,
    progress,
    versionId,
    edge,
    stamp,
    setEdge,
    run: execute,
    cancel,
    applyEdge,
    reset,
  }
}

export interface MattingRunController extends MattingJob {
  isDialogOpen: boolean
  dialogModelId: string | null
  openDownload: (modelId: string) => void
  onDialogOpenChange: (isOpen: boolean) => void
  onModelReady: () => void
}

/**
 * Starts background removals, then refreshes the feed and version stack.
 */
export function useMattingRun(): MattingRunController {
  const { isDialogOpen, dialogModelId, openDialog, openDownload, onDialogOpenChange, takePending } =
    useMattingDialog()

  const job = useMattingJob(openDialog)
  const { run } = job

  const handleModelReady = useCallback(() => {
    const requests = takePending()

    if (requests.length > 0) {
      void run(requests)
    }
  }, [run, takePending])

  return {
    ...job,
    isDialogOpen,
    dialogModelId,
    openDownload,
    onDialogOpenChange,
    onModelReady: handleModelReady,
  }
}
