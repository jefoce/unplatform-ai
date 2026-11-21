'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import { isOneOf } from '@/core/guards'
import type { ToolRecord, ToolRecordSource } from '@/core/schemas/tool-record'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import {
  isModelMissingError,
  TOOL_ACTIVE_STATUSES,
  type ToolAvailabilityEntry,
  type ToolRole,
} from '@/core/tools/tool-types'
import { useHistoryVersionStore, viewedVersionIdOf } from '@/features/shared/history-version-store'
import { createTool, getTool } from '@/lib/api/tools'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

const POLL_MS = 750

interface MattingRequestState {
  outputId: string | null
  request: (outputId: string) => void
  clear: () => void
}

/**
 * One pending request from the card menu, consumed by the stage Tools pill.
 */
export const useMattingRequestStore = create<MattingRequestState>((set) => {
  return {
    outputId: null,
    request: (outputId) => {
      set({ outputId })
    },
    clear: () => {
      set({ outputId: null })
    },
  }
})

/**
 * Opens the stage Tools menu on background removal for one image output.
 */
export function requestRemoveBackground(outputId: string): void {
  useMattingRequestStore.getState().request(outputId)
}

export interface MattingRunRequest {
  item: HistoryItem
  source: ToolAvailabilityEntry
  edge: ToolEdgeMode
}

function recordSource(item: HistoryItem): ToolRecordSource {
  if (isVideoItem(item)) {
    return { recordKind: 'video', recordId: item.recordId }
  }

  return { recordKind: 'image', recordId: item.recordId, outputId: item.id }
}

/**
 * Queues one background removal on a saved image or video output.
 */
export async function startRemoveBackground(request: MattingRunRequest): Promise<ToolRecord> {
  const { item, source, edge } = request
  const origin = recordSource(item)
  const fromVersionId = viewedVersionIdOf(item.recordId, useHistoryVersionStore.getState().viewed)
  let role: ToolRole = 'remove_background'

  if (isVideoItem(item)) {
    role = 'remove_background_video'
  }

  if (source.engine === 'custom') {
    return createTool({
      role,
      engine: 'custom',
      source: origin,
      fromVersionId,
      inputs: { edge },
      binding: {
        provider: 'custom',
        endpointId: source.endpointId,
        modelId: source.modelId,
        pricing: { mode: 'model', usd: 0 },
      },
    })
  }

  return createTool({
    role,
    engine: 'builtin',
    source: origin,
    fromVersionId,
    inputs: { edge, modelId: source.modelId },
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
export async function waitForRemoveBackground(params: WaitParams): Promise<ToolRecord> {
  const { id, signal, onProgress } = params

  for (;;) {
    if (signal.aborted) {
      throw new Error('Background removal cancelled')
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
export function isMattingModelMissing(record: ToolRecord): boolean {
  return record.status === 'failed' && isModelMissingError(record.error)
}

/**
 * True when the queue finished without an image output.
 */
export function isMattingDone(record: ToolRecord): boolean {
  return record.status === 'completed' && !isNil(record.outputs[0])
}
