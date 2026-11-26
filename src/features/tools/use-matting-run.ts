'use client'

import { useCallback, useState } from 'react'
import { find, isEmpty, isNil } from 'lodash-es'

import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import { toolErrorText } from '@/core/tools/tool-types'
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
import { type ToolCompleteParams, type ToolRunJob, useToolRun } from './use-tool-run'

interface ApplyMattingEdgeParams {
  recordId: string
  versionId: string
  edge: ToolEdgeMode
}

interface MattingJob extends ToolRunJob<MattingRunRequest> {
  versionId: string | null
  edge: ToolEdgeMode
  stamp: number
  setEdge: (edge: ToolEdgeMode) => void
  applyEdge: (params: ApplyMattingEdgeParams) => Promise<void>
  reset: () => void
}

function useMattingJob(openDialog: (requests: MattingRunRequest[]) => void): MattingJob {
  const [versionId, setVersionId] = useState<string | null>(null)
  const { edge, stamp, setEdge, applyEdge, resetEdge } = useMattingEdge()

  const reset = useCallback(() => {
    setVersionId(null)
    setEdge('soft')
    resetEdge()
  }, [resetEdge, setEdge])

  const handleComplete = useCallback(
    (params: ToolCompleteParams<MattingRunRequest>) => {
      const { outcome, records, requests } = params

      if (records.some(isMattingModelMissing)) {
        openDialog(requests)

        return
      }

      const failed = find(records, (record) => {
        return !isMattingDone(record)
      })

      if (!isNil(failed)) {
        const errorText = toolErrorText(failed.error)
        const hasErrorText = !isEmpty(errorText)
        const message = hasErrorText ? errorText : 'Background removal failed'

        toastError(null, message)

        return
      }

      if (requests.length === 1) {
        setVersionId(outcome.versionId)
      }
    },
    [openDialog],
  )

  const job = useToolRun({
    start: startRemoveBackground,
    wait: waitForRemoveBackground,
    onComplete: handleComplete,
    errorText: 'Background removal failed',
  })

  const runMatting = useCallback(
    (requests: MattingRunRequest[]) => {
      const first = requests[0]

      if (isNil(first)) {
        return Promise.resolve()
      }

      reset()
      setEdge(first.edge)

      return job.run(requests)
    },
    [job, reset, setEdge],
  )

  return {
    ...job,
    run: runMatting,
    versionId,
    edge,
    stamp,
    setEdge,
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
