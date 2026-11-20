import type {
  MaskRunBody,
  ToolAvailableQuery,
  ToolCreateBody,
  ToolSegmentBody,
  ToolSegmentResult,
} from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { MaskApplyMode } from '@/core/tools/mask/masks'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { apiDelete, apiPost, fetcher } from '@/lib/fetcher'

import { toolKey, TOOLS_KEY, toolsAvailableKey } from './swr-keys'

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

export function runMaskTool(body: MaskRunBody): Promise<ToolRecord> {
  return apiPost<ToolRecord>('/api/tools/mask/run', body)
}

export interface ApplyEditMaskParams {
  recordId: string
  versionId: string | null
  mask: string
  mode?: MaskApplyMode
}

export interface ApplyEditMaskResult {
  versionId: string
  file: string
  width: number
  height: number
}

/**
 * Composes a mask PNG into a new edit version.
 */
export function applyEditMask(params: ApplyEditMaskParams): Promise<ApplyEditMaskResult> {
  return apiPost<ApplyEditMaskResult>('/api/tools/mask', params)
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
  return apiPost<SaveMaskSetResult>('/api/tools/mask', { ...params, mode: 'attach' })
}
