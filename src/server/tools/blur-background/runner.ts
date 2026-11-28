import 'server-only'

import { isNil } from 'lodash-es'

import { isRecordSource, type ToolOutput } from '@/core/schemas/tool-record'
import { BlurBackgroundToolInputSchema } from '@/core/tools/tool-inputs'

import { HttpError } from '../../errors'
import { loadTool } from '../../repos/tools'
import { recordSourceId, versionOutputs } from '../common'
import { runBlurBackground } from './run'

export interface RunBlurBackgroundToolParams {
  id: string
  signal?: AbortSignal
}

/**
 * Blur background runner for the tool queue.
 */
export async function runBlurBackgroundTool(
  params: RunBlurBackgroundToolParams,
): Promise<ToolOutput[]> {
  const { id, signal } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  if (!isRecordSource(record.source) || record.source.recordKind !== 'image') {
    throw new HttpError(400, 'Blur background works on images only')
  }

  const inputs = BlurBackgroundToolInputSchema.parse(record.inputs)

  signal?.throwIfAborted()

  const result = await runBlurBackground({
    request: {
      recordId: recordSourceId(record),
      fromVersionId: record.fromVersionId ?? undefined,
      strength: inputs.strength,
      focus: inputs.focus,
    },
    signal,
  })

  return versionOutputs({ recordId: recordSourceId(record), versionId: result.versionId })
}
