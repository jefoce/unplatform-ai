'use client'

import { isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import {
  isModelMissingError,
  type ToolAvailabilityEntry,
  toolErrorText,
  type ToolRole,
} from '@/core/tools/tool-types'
import { type HistoryItem, isVideoItem, recordSource } from '@/lib/feed/output-items'

import { startToolRun, trackToolRun } from './tool-run'
import { toolParentVersion } from './version-rule'

export interface MattingRunRequest {
  item: HistoryItem
  source: ToolAvailabilityEntry
  edge: ToolEdgeMode
  fromVersionId?: string | null
}

/**
 * Payload for one background removal on a saved image or video output.
 */
export function mattingBody(request: MattingRunRequest): ToolCreateBody {
  const { item, source, edge, fromVersionId } = request
  const isVideo = isVideoItem(item)
  const role: ToolRole = isVideo ? 'remove_background_video' : 'remove_background'

  const base = {
    role,
    source: recordSource(item),
    fromVersionId: toolParentVersion({ item, fromVersionId }),
    inputs: { edge },
  }

  if (source.engine === 'custom') {
    return {
      ...base,
      engine: 'custom',
      inputs: { edge },
      binding: {
        provider: 'custom',
        endpointId: source.endpointId,
        modelId: source.modelId,
        pricing: { mode: 'model', usd: 0 },
      },
    }
  }

  return { ...base, engine: 'builtin', inputs: { edge, modelId: source.modelId } }
}

interface WaitParams {
  id: string
  signal: AbortSignal
  onProgress: (progress: number | null) => void
}

/**
 * Waits on the polled tool record until the queue reaches a terminal status.
 */
export function waitForRemoveBackground(params: WaitParams): Promise<ToolRecord> {
  const { id, onProgress } = params

  return trackToolRun(id, onProgress).onComplete()
}

/**
 * Queues one background removal on a saved image or video output.
 */
export function startRemoveBackground(request: MattingRunRequest): Promise<ToolRecord> {
  return startToolRun(mattingBody(request))
}

/**
 * True when the queue stopped because the pack is not installed.
 */
export function isMattingModelMissing(record: ToolRecord): boolean {
  return record.status === 'failed' && isModelMissingError(toolErrorText(record.error))
}

/**
 * True when the queue finished without an image output.
 */
export function isMattingDone(record: ToolRecord): boolean {
  return record.status === 'completed' && !isNil(record.outputs[0])
}
