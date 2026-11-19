'use client'

import { useCallback, useState } from 'react'
import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import { toastError } from '@/lib/notify'

import {
  isMattingDone,
  isMattingModelMissing,
  type MattingRunRequest,
  startRemoveBackground,
  waitForRemoveBackground,
} from './matting-action'
import { useMattingDialog } from './use-matting-dialog'
import { useMattingEdge } from './use-matting-edge'

interface ApplyMattingEdgeParams {
  recordId: string
  versionId: string
  edge: ToolEdgeMode
}

export interface MattingRunController {
  isRunning: boolean
  progress: number | null
  versionId: string | null
  edge: ToolEdgeMode
  stamp: number
  isDialogOpen: boolean
  setEdge: (edge: ToolEdgeMode) => void
  run: (request: MattingRunRequest) => Promise<void>
  applyEdge: (params: ApplyMattingEdgeParams) => Promise<void>
  reset: () => void
  onDialogOpenChange: (isOpen: boolean) => void
  onModelReady: () => void
}

/**
 * Starts one background removal, then refreshes the feed and version stack.
 */
export function useMattingRun(): MattingRunController {
  const [isRunning, setIsRunning] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [versionId, setVersionId] = useState<string | null>(null)
  const { edge, stamp, setEdge, applyEdge, refreshRecord, resetEdge } = useMattingEdge()
  const { isDialogOpen, openDialog, onDialogOpenChange, takePending } = useMattingDialog()

  const reset = useCallback(() => {
    setVersionId(null)
    setProgress(null)
    setEdge('soft')
    resetEdge()
  }, [resetEdge, setEdge])

  const execute = useCallback(
    async (request: MattingRunRequest) => {
      const signal = new AbortController().signal

      reset()
      setEdge(request.edge)
      setIsRunning(true)
      setProgress(0)

      try {
        const started = await startRemoveBackground(request)

        const record = await waitForRemoveBackground({
          id: started.id,
          signal,
          onProgress: setProgress,
        })

        if (isMattingModelMissing(record)) {
          openDialog(request)

          return
        }

        if (!isMattingDone(record)) {
          toastError(record.error ?? 'Background removal failed')

          return
        }

        const coverId = await refreshRecord(request.item.recordId)

        setVersionId(coverId)
      } catch (error) {
        toastError(messageOf(error, 'Background removal failed'))
      } finally {
        setIsRunning(false)
        setProgress(null)
      }
    },
    [openDialog, refreshRecord, reset, setEdge],
  )

  const handleModelReady = useCallback(() => {
    const request = takePending()

    if (!isNil(request)) {
      void execute(request)
    }
  }, [execute, takePending])

  return {
    isRunning,
    progress,
    versionId,
    edge,
    stamp,
    isDialogOpen,
    setEdge,
    run: execute,
    applyEdge,
    reset,
    onDialogOpenChange,
    onModelReady: handleModelReady,
  }
}
