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
  waitForRemoveBackground,
} from './matting-action'
import { useMattingEdge } from './use-matting-edge'
import type { ToolModelDownload } from './use-tool-model-download'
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

function useMattingJob(download: ToolModelDownload): MattingJob {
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
      const missing = find(records, isMattingModelMissing)

      if (!isNil(missing)) {
        download.openFor(missingModelIdsOf(missing.error))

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
    [download],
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

/**
 * Starts background removals, then refreshes the feed and version stack.
 */
export function useMattingRun(download: ToolModelDownload): MattingJob {
  return useMattingJob(download)
}
