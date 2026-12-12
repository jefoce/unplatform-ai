import 'server-only'

import { isNil } from 'lodash-es'

import { isRecordSource } from '@/core/schemas/tool-record'
import { DepthMapToolInputSchema } from '@/core/tools/depth-map'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolOutput } from '@/core/tools/tool-output'
import { isVideoToolRole } from '@/core/tools/tool-types'

import { HttpError } from '../../errors'
import { loadTool } from '../../repos/tools'
import { assertVideoToolReady } from '../availability'
import { toolRunId } from '../common'
import { probeSourceMeta } from '../onnx/source-meta'
import { resolveToolSource } from '../source'
import { runDepthImage } from './image'
import { runDepthVideo } from './video'

export interface RunDepthMapToolParams {
  id: string
  signal?: AbortSignal
}

/**
 * Depth map runner for the tool queue.
 */
export async function runDepthMapTool(params: RunDepthMapToolParams): Promise<ToolOutput[]> {
  const { id, signal } = params
  const record = await loadTool(id)

  if (isNil(record)) {
    throw new HttpError(404, 'Tool not found')
  }

  const inputs = DepthMapToolInputSchema.parse(record.inputs)
  const runSignal = signal ?? new AbortController().signal

  signal?.throwIfAborted()

  if (isVideoToolRole(record.role)) {
    const source = await resolveToolSource({
      record,
      fromVersionId: record.fromVersionId ?? null,
      kind: 'video',
    })

    await assertVideoToolReady()

    const output = await runDepthVideo({
      id,
      runId: toolRunId(record),
      sourcePath: source.file,
      inputs,
      signal: runSignal,
    })

    return [output]
  }

  if (isRecordSource(record.source) && record.source.recordKind !== 'image') {
    throw new HttpError(400, 'Depth map works on images only')
  }

  const source = await resolveToolSource({
    record,
    fromVersionId: record.fromVersionId ?? null,
    probe: probeSourceMeta,
    kind: 'image',
    action: TOOL_CATALOG.depth_map.verb,
  })

  const output = await runDepthImage({ source, inputs, signal })

  return [output]
}
