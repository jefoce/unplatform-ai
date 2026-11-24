import type {
  ToolAvailableQuery,
  ToolCreateBody,
  ToolSegmentBody,
  ToolSegmentResult,
} from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { CleanUpRequest } from '@/core/tools/clean-up'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { apiDelete, apiPost, fetcher } from '@/lib/fetcher'

import { toolKey, TOOLS_KEY, toolsAvailableKey } from './swr-keys'

export const CLEAN_UP_ROUTE = '/api/tools/clean-up'
export const RESTORE_ROUTE = '/api/tools/restore'
export const BLUR_BACKGROUND_ROUTE = '/api/tools/blur-background'
export const BLUR_PREVIEW_ROUTE = '/api/tools/blur-preview'
export const SMOOTH_MOTION_ROUTE = '/api/tools/smooth-motion'

export function createTool(body: ToolCreateBody): Promise<ToolRecord> {
  return apiPost<ToolRecord>(TOOLS_KEY, body)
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

export function cancelTool(id: string): Promise<void> {
  return apiPost<void>(`${toolKey(id)}/cancel`)
}

export function availableTools(query: ToolAvailableQuery = {}): Promise<ToolAvailabilityEntry[]> {
  return fetcher<ToolAvailabilityEntry[]>(toolsAvailableKey(query))
}

export function segmentTool(body: ToolSegmentBody): Promise<ToolSegmentResult> {
  return apiPost<ToolSegmentResult>('/api/tools/segment', body)
}

export interface SaveMaskSetParams {
  recordId: string
  versionId: string | null
  masks: string[]
}

export interface SaveMaskSetResult {
  maskRefs: string[]
}

/**
 * Attaches the mask set to its version without creating another version.
 */
export function saveMaskSet(params: SaveMaskSetParams): Promise<SaveMaskSetResult> {
  return apiPost<SaveMaskSetResult>('/api/tools/mask', params)
}

export interface CleanUpResult {
  versionId: string
}

/**
 * Runs one built-in clean up engine on the version mask set.
 */
export function runCleanUp(body: CleanUpRequest): Promise<CleanUpResult> {
  return apiPost<CleanUpResult>(CLEAN_UP_ROUTE, body)
}
