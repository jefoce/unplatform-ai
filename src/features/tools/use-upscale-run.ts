'use client'

import { find, isEmpty, isNil } from 'lodash-es'
import { useSWRConfig } from 'swr'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { missingModelIdsOf, toolErrorText } from '@/core/tools/tool-types'
import { editStackKey } from '@/lib/api/swr-keys'
import { cancelTool } from '@/lib/api/tools'
import { toastError } from '@/lib/notify'

import { finishToolRun } from './tool-run-finish'
import { runToolRequests } from './tool-run-requests'
import { useToolRunKindState } from './tool-run-status'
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

/**
 * Starts upscale jobs and opens the shared pack dialog when the model is missing.
 */
export function useUpscaleRun(download: ToolModelDownload): ToolRunJob<UpscaleRunRequest> {
  const { mutate } = useSWRConfig()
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
        refreshStack: (recordId) => {
          return mutate(editStackKey(recordId))
        },
      })

      reportUpscale(records, download)
    } catch (error) {
      toastError(error, 'Upscale failed')
    }
  }

  const cancel = async (): Promise<void> => {
    await Promise.all(
      runState.activeIds.map((id) => {
        return cancelTool(id)
      }),
    ).catch(() => {
      return null
    })
  }

  return { isRunning: runState.isRunning, progress: runState.progress, run, cancel }
}
