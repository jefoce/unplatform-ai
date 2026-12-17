import 'server-only'

import { isNil } from 'lodash-es'

import { isRecordSource } from '@/core/schemas/tool-record'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { BlurBackgroundToolInputSchema } from '@/core/tools/tool-inputs'
import type { ToolOutput } from '@/core/tools/tool-output'

import { HttpError } from '../../errors'
import { loadTool } from '../../repos/tools'
import { probeSourceMeta } from '../onnx/source-meta'
import { resolveToolSource } from '../source'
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

  if (isRecordSource(record.source) && record.source.recordKind !== 'image') {
    throw new HttpError(400, 'Blur background works on images only')
  }

  const inputs = BlurBackgroundToolInputSchema.parse(record.inputs)

  signal?.throwIfAborted()

  const source = await resolveToolSource({
    record,
    fromVersionId: record.fromVersionId ?? null,
    probe: probeSourceMeta,
    kind: 'image',
    action: TOOL_CATALOG.blur_background.verb,
  })

  const output = await runBlurBackground({
    request: { strength: inputs.strength, focus: inputs.focus },
    source,
    signal,
  })

  return [output]
}
