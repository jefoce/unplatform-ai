'use client'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { ToolRecord, ToolRecordSource } from '@/core/schemas/tool-record'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import { TOOL_ACTIVE_STATUSES, TOOL_MODEL_MISSING_ERROR } from '@/core/tools/tool-types'
import { createTool, getTool } from '@/lib/api/tools'
import type { ImageGridItem } from '@/lib/feed/output-items'

const POLL_MS = 750

export interface UpscaleRunRequest {
  item: ImageGridItem
  scale: UpscaleScale
}

export interface UpscaleRunSize {
  width: number
  height: number
}

/**
 * Saved dimensions of the card output.
 * Null while it cannot be read.
 */
export function upscaleSourceSize(item: ImageGridItem): UpscaleRunSize | null {
  const output = item.output

  if (isNil(output) || output.status !== 'saved') {
    return null
  }

  if (isNil(output.width) || isNil(output.height)) {
    return null
  }

  if (output.width <= 0 || output.height <= 0) {
    return null
  }

  return { width: output.width, height: output.height }
}

function recordSource(item: ImageGridItem): ToolRecordSource {
  return { recordKind: 'image', recordId: item.recordId, outputId: item.id }
}

/**
 * Queues one built-in upscale for a saved image output.
 */
export async function startUpscale(request: UpscaleRunRequest): Promise<ToolRecord> {
  const { item, scale } = request

  return createTool({
    role: 'upscale',
    engine: 'builtin',
    source: recordSource(item),
    inputs: { scale },
  })
}

interface WaitParams {
  id: string
  signal: AbortSignal
  onProgress: (progress: number | null) => void
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/**
 * Polls one tool record until the queue reaches a terminal status.
 */
export async function waitForUpscale(params: WaitParams): Promise<ToolRecord> {
  const { id, signal, onProgress } = params

  for (;;) {
    if (signal.aborted) {
      throw new Error('Upscale cancelled')
    }

    const record = await getTool(id)

    onProgress(record.progress ?? null)

    if (!isOneOf(TOOL_ACTIVE_STATUSES, record.status)) {
      return record
    }

    await pause(POLL_MS)
  }
}

/**
 * True when the queue stopped because the pack is not installed.
 */
export function isModelMissing(record: ToolRecord): boolean {
  return record.status === 'failed' && record.error === TOOL_MODEL_MISSING_ERROR
}
