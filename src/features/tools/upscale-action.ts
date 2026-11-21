'use client'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { ToolRecord, ToolRecordSource } from '@/core/schemas/tool-record'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import { isModelMissingError, TOOL_ACTIVE_STATUSES, type ToolRole } from '@/core/tools/tool-types'
import { useHistoryVersionStore, viewedVersionIdOf } from '@/features/shared/history-version-store'
import { createTool, getTool } from '@/lib/api/tools'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

const POLL_MS = 750

export interface UpscaleRunRequest {
  item: HistoryItem
  scale: UpscaleScale
  modelId: string
}

export interface UpscaleRunSize {
  width: number
  height: number
}

/**
 * Saved dimensions of the card output.
 * Null while it cannot be read.
 */
function videoSourceSize(item: HistoryItem): UpscaleRunSize | null {
  if (!isVideoItem(item) || isNil(item.width) || isNil(item.height)) {
    return null
  }

  if (item.width <= 0 || item.height <= 0) {
    return null
  }

  return { width: item.width, height: item.height }
}

export function upscaleSourceSize(item: HistoryItem): UpscaleRunSize | null {
  if (isVideoItem(item)) {
    return videoSourceSize(item)
  }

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

function recordSource(item: HistoryItem): ToolRecordSource {
  if (isVideoItem(item)) {
    return { recordKind: 'video', recordId: item.recordId }
  }

  return { recordKind: 'image', recordId: item.recordId, outputId: item.id }
}

/**
 * Queues one built-in upscale for a saved image or video output.
 */
export async function startUpscale(request: UpscaleRunRequest): Promise<ToolRecord> {
  const { item, scale, modelId } = request
  const fromVersionId = viewedVersionIdOf(item.recordId, useHistoryVersionStore.getState().viewed)
  let role: ToolRole = 'upscale'

  if (isVideoItem(item)) {
    role = 'upscale_video'
  }

  return createTool({
    role,
    engine: 'builtin',
    source: recordSource(item),
    fromVersionId,
    inputs: { scale, modelId },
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
  return record.status === 'failed' && isModelMissingError(record.error)
}
