import {
  type SaveMaskSetResult,
  type ToolAvailableQuery,
  type ToolCancelOutcome,
  ToolCancelResultSchema,
  type ToolCreateBody,
  type ToolSegmentBody,
  type ToolSegmentResult,
} from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { BlurPreviewRequest, BlurPreviewResponse } from '@/core/tools/blur-background'
import type {
  CleanUpApplyRequest,
  CleanUpApplyResponse,
  CleanUpCancelRequest,
  CleanUpPreviewRequest,
  CleanUpPreviewResponse,
} from '@/core/tools/clean-up-preview'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { apiDelete, apiPost, apiPostWithHeaders, apiRequest, fetcher } from '@/lib/fetcher'

import { idempotencyHeaders, newIdempotencyKey } from './idempotency'
import { CLEAN_UP_ENGINES_KEY, toolKey, TOOLS_KEY, toolsAvailableKey } from './swr-keys'

const BLUR_PREVIEW_ROUTE = '/api/tools/blur-preview'

const CLEAN_UP_PREVIEW_ROUTE = '/api/tools/clean-up/preview'

export function createTool(body: ToolCreateBody): Promise<ToolRecord> {
  return apiPostWithHeaders<ToolRecord>({
    url: TOOLS_KEY,
    body,
    headers: idempotencyHeaders(newIdempotencyKey()),
  })
}

export function listTools(): Promise<ToolRecord[]> {
  return fetcher<ToolRecord[]>(TOOLS_KEY)
}

export function getTool(id: string): Promise<ToolRecord> {
  return fetcher<ToolRecord>(toolKey(id))
}

export function removeTool(id: string): Promise<void> {
  return apiDelete<void>(toolKey(id))
}

export async function cancelTool(id: string): Promise<ToolCancelOutcome> {
  const result = await apiPost<unknown>(`${toolKey(id)}/cancel`)

  return ToolCancelResultSchema.parse(result).outcome
}

export function availableTools(query: ToolAvailableQuery = {}): Promise<ToolAvailabilityEntry[]> {
  return fetcher<ToolAvailabilityEntry[]>(toolsAvailableKey(query))
}

export function cleanUpEngines(): Promise<ToolAvailabilityEntry[]> {
  return fetcher<ToolAvailabilityEntry[]>(CLEAN_UP_ENGINES_KEY)
}

export function segmentTool(body: ToolSegmentBody): Promise<ToolSegmentResult> {
  return apiPost<ToolSegmentResult>('/api/tools/segment', body)
}

export function previewCleanUp(
  body: CleanUpPreviewRequest,
  signal?: AbortSignal,
): Promise<CleanUpPreviewResponse> {
  return apiRequest<CleanUpPreviewResponse>(CLEAN_UP_PREVIEW_ROUTE, {
    method: 'POST',
    body: JSON.stringify(body),
    signal,
  })
}

export function previewBlur(
  body: BlurPreviewRequest,
  signal?: AbortSignal,
): Promise<BlurPreviewResponse> {
  return apiRequest<BlurPreviewResponse>(BLUR_PREVIEW_ROUTE, {
    method: 'POST',
    body: JSON.stringify(body),
    signal,
  })
}

export function applyCleanUpPreview(
  body: CleanUpApplyRequest,
  signal?: AbortSignal,
): Promise<CleanUpApplyResponse> {
  return apiRequest<CleanUpApplyResponse>('/api/tools/clean-up/apply', {
    method: 'POST',
    body: JSON.stringify(body),
    signal,
  })
}

export function cancelCleanUpPreview(body: CleanUpCancelRequest): Promise<void> {
  return apiPost<void>('/api/tools/clean-up/cancel', body)
}

export interface SaveMaskSetParams {
  recordId: string
  versionId: string | null
  masks: string[]
}

/**
 * Attaches the mask set to its version without creating another version.
 * An aborted signal leaves the server free to skip the append.
 */
export function saveMaskSet(
  params: SaveMaskSetParams,
  signal?: AbortSignal,
): Promise<SaveMaskSetResult> {
  return apiRequest<SaveMaskSetResult>('/api/tools/mask', {
    method: 'POST',
    body: JSON.stringify(params),
    signal,
  })
}
