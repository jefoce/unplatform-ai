'use client'

import { useCallback, useRef, useState } from 'react'
import { find, isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import { cancelTool } from '@/lib/api/tools'
import { toastError } from '@/lib/notify'

import {
  isMattingDone,
  isMattingModelMissing,
  mattingBody,
  type MattingRunRequest,
} from './matting-action'
import { startToolRun, trackToolRun } from './tool-run'
import { useMattingDialog } from './use-matting-dialog'
import { useMattingEdge } from './use-matting-edge'
import { recordCoverVersionOf } from './version-rule'

interface ApplyMattingEdgeParams {
  recordId: string
  versionId: string
  edge: ToolEdgeMode
}

interface MattingJobsParams {
  requests: MattingRunRequest[]
  onProgress: (progress: number | null) => void
  onStarted: (ids: string[]) => void
}

async function runMattingJobs(params: MattingJobsParams): Promise<ToolRecord[]> {
  const { requests, onProgress, onStarted } = params
  const tools: ToolRecord[] = []

  for (const request of requests) {
    tools.push(await startToolRun(mattingBody(request)))
  }

  onStarted(
    tools.map((tool) => {
      return tool.id
    }),
  )

  return Promise.all(
    tools.map((tool) => {
      return trackToolRun(tool.id, onProgress).onComplete()
    }),
  )
}

async function cancelJobs(controller: AbortController | null, ids: string[]): Promise<void> {
  controller?.abort()

  await Promise.all(ids.map(cancelTool)).catch(() => {
    return null
  })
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

      abortRef.current = new AbortController()
      const controller = new AbortController()

      abortRef.current = controller
      reset()
      setEdge(first.edge)
      setIsRunning(true)
      setProgress(0)

      try {
        const records = await runMattingJobs({
          requests,
          onProgress: setProgress,
          onStarted: (ids) => {
            activeIds.current = ids
          },
        })

        if (controller.signal.aborted) {
          return
        }

        if (records.some(isMattingModelMissing)) {
          openDialog(requests)

          return
        }

        const failed = find(records, (record) => {
          return !isMattingDone(record)
        })

        if (!isNil(failed)) {
          toastError(failed.error ?? 'Background removal failed')

          return
        }

        if (requests.length === 1) {
          setVersionId(await recordCoverVersionOf(first.item.recordId))
        }
      } catch (error) {
        toastError(messageOf(error, 'Background removal failed'))
      } finally {
        activeIds.current = []
        abortRef.current = null
        setIsRunning(false)
        setProgress(null)
      }
    },
    [openDialog, reset, setEdge],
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
