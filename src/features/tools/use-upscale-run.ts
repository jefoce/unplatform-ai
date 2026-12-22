'use client'

import { find, isEmpty, isNil } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { missingModelIdsOf, toolErrorText } from '@/core/tools/tool-types'
import { toastError } from '@/lib/notify'

import { finishToolRun } from './tool-run-finish'
import { cancelToolRuns, refreshToolStack, runToolRequests } from './tool-run-requests'
import { activeToolRunIdsOfKind, useToolRunKindState } from './tool-run-status'
import type { ToolRunJob } from './tool-run-types'
import { isModelMissing, startUpscale, type UpscaleRunRequest } from './upscale-action'
import type { ToolModelDownload } from './use-tool-model-download'

function reportUpscale(records: ToolRecord[], download: ToolModelDownload): void {
  const missing = find(records, isModelMissing)

  if (!isNil(missing)) {
    download.openFor(missingModelIdsOf(missing.error))

    return
  }

  const failed = find(records, { status: 'failed' })

  if (isNil(failed)) {
    return
  }

  const errorText = toolErrorText(failed.error)
  const hasErrorText = !isEmpty(errorText)
  const message = hasErrorText ? errorText : 'Upscale failed'

  toastError(null, message)
}

async function cancelUpscaleRuns(recordIds: readonly string[]): Promise<void> {
  await cancelToolRuns(activeToolRunIdsOfKind('upscale', recordIds))
}

/**
 * Starts upscale jobs and opens the shared pack dialog when the model is missing.
 */
export function useUpscaleRun(download: ToolModelDownload): ToolRunJob<UpscaleRunRequest> {
  const runState = useToolRunKindState('upscale')

  const run = async (requests: UpscaleRunRequest[]): Promise<void> => {
    const first = requests[0]

    if (isNil(first)) {
      return
    }

    try {
      const records = await runToolRequests(requests, startUpscale)

      await finishToolRun({
        records,
        refreshStack: refreshToolStack,
      })

      reportUpscale(records, download)
    } catch (error) {
      toastError(error, 'Upscale failed')
    }
  }

  return {
    isRunning: runState.isRunning,
    progress: runState.progress,
    run,
    cancel: cancelUpscaleRuns,
  }
}
