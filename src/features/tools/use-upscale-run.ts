'use client'

import { useCallback } from 'react'
import { find, isEmpty, isNil } from 'lodash-es'

import { missingModelIdsOf, toolErrorText } from '@/core/tools/tool-types'
import { toastError } from '@/lib/notify'

import {
  isModelMissing,
  startUpscale,
  type UpscaleRunRequest,
  waitForUpscale,
} from './upscale-action'
import type { ToolModelDownload } from './use-tool-model-download'
import { type ToolCompleteParams, type ToolRunJob, useToolRun } from './use-tool-run'

/**
 * Starts upscale jobs and opens the shared pack dialog when the model is missing.
 */
export function useUpscaleRun(download: ToolModelDownload): ToolRunJob<UpscaleRunRequest> {
  const handleComplete = useCallback(
    (params: ToolCompleteParams<UpscaleRunRequest>) => {
      const { records } = params
      const missing = find(records, isModelMissing)

      if (!isNil(missing)) {
        download.openFor(missingModelIdsOf(missing.error))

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
    [download],
  )

  return useToolRun({
    start: startUpscale,
    wait: waitForUpscale,
    errorText: 'Upscale failed',
    onComplete: handleComplete,
  })
}
