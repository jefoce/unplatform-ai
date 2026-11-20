import { isNil } from 'lodash-es'

import type { MaskRunBody } from '@/core/api/tools'
import { CUSTOM_IMAGE_MAX_WAIT_MS, MASK_RUN_POLL_MS } from '@/core/constants'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { getTool, runMaskTool } from '@/lib/api/tools'

export async function startMaskRun(params: MaskRunBody): Promise<ToolRecord> {
  return runMaskTool(params)
}

interface WaitMaskRunParams {
  id: string
  signal: AbortSignal
}

export async function waitForMaskRun(params: WaitMaskRunParams): Promise<ToolRecord> {
  const { id, signal } = params
  const deadline = Date.now() + CUSTOM_IMAGE_MAX_WAIT_MS

  while (!signal.aborted) {
    const record = await getTool(id)

    if (record.status !== 'queued' && record.status !== 'running' && record.status !== 'saving') {
      return record
    }

    if (!isNil(record.outputs[0])) {
      return record
    }

    if (Date.now() >= deadline) {
      throw new Error('Mask run did not finish in time')
    }

    await new Promise((resolve) => {
      setTimeout(resolve, MASK_RUN_POLL_MS)
    })
  }

  throw new Error('Mask run was cancelled')
}
