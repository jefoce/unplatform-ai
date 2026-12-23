'use client'

import { isEmpty, isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import { type ToolRecord, toolSourceForCreate } from '@/core/schemas/tool-record'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import { buildToolOptions } from '@/core/tools/tool-option-request'
import {
  isModelMissingError,
  type ToolAvailabilityEntry,
  toolErrorText,
  type ToolRole,
} from '@/core/tools/tool-types'
import { stageVersionIdOf } from '@/features/shared/history-version-store'
import { type HistoryItem, isVideoItem, recordSource } from '@/lib/feed/output-items'

import { startToolRun } from './tool-run'
import { toolParentVersion } from './version-rule'

export interface UpscaleRunRequest {
  item: HistoryItem
  scale: UpscaleScale
  modelId: string
  source: ToolAvailabilityEntry
  fromVersionId?: string | null
  toolOptions?: Record<string, string | number>
}

export interface UpscaleRunSize {
  width: number
  height: number
}

interface UpscaleVersionParams {
  item: HistoryItem
  isBatch: boolean
  versionId: string | null
}

/**
 * Version a run starts from, one per selected item in a batch.
 */
export function upscaleVersionFor(params: UpscaleVersionParams): string | null {
  const { item, isBatch, versionId } = params

  if (!isBatch) {
    return versionId
  }

  return stageVersionIdOf({ item })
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

/**
 * Payload for one upscale of a saved image or video output.
 */
export function upscaleBody(request: UpscaleRunRequest): ToolCreateBody {
  const { item, scale, modelId, source, fromVersionId, toolOptions } = request
  const isVideo = isVideoItem(item)
  const role: ToolRole = isVideo ? 'upscale_video' : 'upscale'

  const engine = source.engine === 'custom' ? 'custom' : 'builtin'

  const body: ToolCreateBody = {
    role,
    engine,
    source: toolSourceForCreate(recordSource(item)),
    fromVersionId: toolParentVersion({ item, fromVersionId }),
    inputs: { scale, modelId },
  }

  const derivedOptions = buildToolOptions({
    kind: 'upscale',
    source,
    inputs: { scale, modelId },
    extraValues: toolOptions,
  })

  if (!isEmpty(derivedOptions)) {
    body.toolOptions = derivedOptions
  }

  if (source.engine === 'custom' && !isNil(source.endpointId)) {
    body.binding = {
      provider: 'custom',
      endpointId: source.endpointId,
      modelId: source.modelId,
      pricing: { mode: 'model', usd: 0 },
    }
  }

  return body
}

/**
 * Queues one built-in upscale for a saved image or video output.
 */
export function startUpscale(request: UpscaleRunRequest): Promise<ToolRecord> {
  return startToolRun(upscaleBody(request))
}

/**
 * True when the queue stopped because the pack is not installed.
 */
export function isModelMissing(record: ToolRecord): boolean {
  return record.status === 'failed' && isModelMissingError(toolErrorText(record.error))
}
