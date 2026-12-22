'use client'

import { useCallback, useState } from 'react'
import { find, isEmpty, isNil } from 'lodash-es'

import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import { missingModelIdsOf, toolErrorText } from '@/core/tools/tool-types'
import { toastError } from '@/lib/notify'

import {
  isMattingDone,
  isMattingModelMissing,
  type MattingRunRequest,
  startRemoveBackground,
} from './matting-action'
import { finishToolRun } from './tool-run-finish'
import { cancelToolRuns, refreshToolStack, runToolRequests } from './tool-run-requests'
import { activeToolRunIdsOfKind, useToolRunKindState } from './tool-run-status'
import type { ToolCompleteParams, ToolRunJob } from './tool-run-types'
import { useMattingEdge } from './use-matting-edge'
import type { ToolModelDownload } from './use-tool-model-download'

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

function useMattingJob(download: ToolModelDownload): MattingJob {
  const [versionId, setVersionId] = useState<string | null>(null)
  const { edge, stamp, setEdge, applyEdge, resetEdge } = useMattingEdge()
  const runState = useToolRunKindState('remove_background')

  const reset = useCallback(() => {
    setVersionId(null)
    setEdge('soft')
    resetEdge()
  }, [resetEdge, setEdge])

  const handleComplete = useCallback(
    (params: ToolCompleteParams<MattingRunRequest>) => {
      const { outcome, records, requests } = params
      const missing = find(records, isMattingModelMissing)

      if (!isNil(missing)) {
        download.openFor(missingModelIdsOf(missing.error))

        return
      }

      const failed = find(records, (record) => {
        if (record.status === 'cancelled' || record.status === 'cancel_unconfirmed') {
          return false
        }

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
    [download],
  )

  const run = async (requests: MattingRunRequest[]): Promise<void> => {
    const first = requests[0]

    if (isNil(first)) {
      return
    }

    reset()
    setEdge(first.edge)

    try {
      const records = await runToolRequests(requests, startRemoveBackground)

      const outcome = await finishToolRun({
        records,
        refreshStack: refreshToolStack,
      })

      handleComplete({ outcome, records, requests })
    } catch (error) {
      toastError(error, 'Background removal failed')
    }
  }

  return {
    isRunning: runState.isRunning,
    progress: runState.progress,
    run,
    cancel: cancelMattingRuns,
    versionId,
    edge,
    stamp,
    setEdge,
    applyEdge,
    reset,
  }
}

async function cancelMattingRuns(recordIds: readonly string[]): Promise<void> {
  await cancelToolRuns(activeToolRunIdsOfKind('remove_background', recordIds))
}

/**
 * Starts background removals, then refreshes the feed and version stack.
 */
export function useMattingRun(download: ToolModelDownload): MattingJob {
  return useMattingJob(download)
}
