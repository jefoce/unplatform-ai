import type {
  ToolAvailableQuery,
  ToolCreateBody,
  ToolSegmentBody,
  ToolSegmentResult,
} from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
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

export interface ApplyEditMaskParams {
  recordId: string
  versionId: string | null
  mask: string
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
