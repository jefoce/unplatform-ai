'use client'

import { useCallback, useRef, useState } from 'react'
import { find, isEmpty, isNil } from 'lodash-es'

import { toolErrorText } from '@/core/tools/tool-types'
import { toastError } from '@/lib/notify'

import {
  isModelMissing,
  startUpscale,
  type UpscaleRunRequest,
  waitForUpscale,
} from './upscale-action'
import { type ToolCompleteParams, type ToolRunJob, useToolRun } from './use-tool-run'

export interface UpscaleRunController extends ToolRunJob<UpscaleRunRequest> {
  isDialogOpen: boolean
  dialogModelId: string | null
  openDownload: (modelId: string) => void
  onDialogOpenChange: (isOpen: boolean) => void
  onModelReady: () => void
}

/**
 * Starts upscale jobs and offers the pack download when the model is missing.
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

  const handleComplete = useCallback(
    (params: ToolCompleteParams<UpscaleRunRequest>) => {
      const { records, requests } = params

      if (records.some(isModelMissing)) {
        handleMissing(requests)

        return
      }

      const failed = find(records, { status: 'failed' })

      if (!isNil(failed)) {
        const errorText = toolErrorText(failed.error)
        const hasErrorText = !isEmpty(errorText)
        const message = hasErrorText ? errorText : 'Upscale failed'

        toastError(null, message)
      }
    },
    [handleMissing],
  )

  const job = useToolRun({
    start: startUpscale,
    wait: waitForUpscale,
    errorText: 'Upscale failed',
    onComplete: handleComplete,
  })

  const openDownload = useCallback((modelId: string) => {
    pending.current = null
    setDialogModelId(modelId)
    setIsDialogOpen(true)
  }, [])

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
