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

type RefreshRecord = (recordId: string) => Promise<string | null>

async function refreshRecords(
  requests: MattingRunRequest[],
  refresh: RefreshRecord,
): Promise<(string | null)[]> {
  const recordIds = [
    ...new Set(
      requests.map((request) => {
        return request.item.recordId
      }),
    ),
  ]

  const covers = await Promise.all(
    recordIds.map((recordId) => {
      return refresh(recordId)
    }),
  )

  return covers
}

export interface MattingRunController {
  isRunning: boolean
  progress: number | null
  versionId: string | null
  edge: ToolEdgeMode
  stamp: number
  isDialogOpen: boolean
  setEdge: (edge: ToolEdgeMode) => void
  run: (requests: MattingRunRequest[]) => Promise<void>
  applyEdge: (params: ApplyMattingEdgeParams) => Promise<void>
  reset: () => void
  onDialogOpenChange: (isOpen: boolean) => void
  onModelReady: () => void
}

/**
 * Starts background removals, then refreshes the feed and version stack.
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
    async (requests: MattingRunRequest[]) => {
      const first = requests[0]

      if (isNil(first)) {
        return
      }

      const signal = new AbortController().signal

      reset()
      setEdge(first.edge)
      setIsRunning(true)
      setProgress(0)

      try {
        const started = await Promise.all(
          requests.map((request) => {
            return startRemoveBackground(request)
          }),
        )

        const records = await Promise.all(
          started.map((record) => {
            return waitForRemoveBackground({ id: record.id, signal, onProgress: setProgress })
          }),
        )

        if (records.some(isMattingModelMissing)) {
          openDialog(requests)

          return
        }

        const failed = records.find((record) => {
          return !isMattingDone(record)
        })

        if (!isNil(failed)) {
          toastError(failed.error ?? 'Background removal failed')

          return
        }

        const covers = await refreshRecords(requests, refreshRecord)

        if (requests.length === 1) {
          setVersionId(covers[0] ?? null)
        }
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
    const requests = takePending()

    if (requests.length > 0) {
      void execute(requests)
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
