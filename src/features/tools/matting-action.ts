'use client'

import { isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import { type ToolRecord, toolSourceForCreate } from '@/core/schemas/tool-record'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import { buildToolOptions } from '@/core/tools/tool-option-request'
import type { ToolOptionValue } from '@/core/tools/tool-option-spec-types'
import {
  isModelMissingError,
  type ToolAvailabilityEntry,
  toolErrorText,
  type ToolRole,
} from '@/core/tools/tool-types'
import { type HistoryItem, isVideoItem, recordSource } from '@/lib/feed/output-items'

import { startToolRun } from './tool-run'
import { toolParentVersion } from './version-rule'

export interface MattingRunRequest {
  item: HistoryItem
  source: ToolAvailabilityEntry
  edge: ToolEdgeMode
  fromVersionId?: string | null
  toolOptions?: Record<string, ToolOptionValue>
}

/**
 * Payload for one background removal on a saved image or video output.
 */
export function mattingBody(request: MattingRunRequest): ToolCreateBody {
  const { item, source, edge, fromVersionId, toolOptions } = request
  const isVideo = isVideoItem(item)
  const role: ToolRole = isVideo ? 'remove_background_video' : 'remove_background'

  const options = buildToolOptions({
    kind: 'remove_background',
    source,
    inputs: { edge, modelId: source.modelId },
    extraValues: toolOptions,
  })

  if (source.engine === 'custom') {
    const custom: ToolCreateBody = {
      role,
      source: toolSourceForCreate(recordSource(item)),
      fromVersionId: toolParentVersion({ item, fromVersionId }),
      inputs: { edge },
      engine: 'custom',
      binding: {
        provider: 'custom',
        endpointId: source.endpointId,
        modelId: source.modelId,
        pricing: { mode: 'model', usd: 0 },
      },
    }

    if (!isNil(options)) {
      custom.toolOptions = options
    }

    return custom
  }

  return {
    role,
    source: toolSourceForCreate(recordSource(item)),
    fromVersionId: toolParentVersion({ item, fromVersionId }),
    inputs: { edge, modelId: source.modelId },
    engine: 'builtin',
  }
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
