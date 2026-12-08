import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolKind } from '@/core/tools/tool-kind'
import type { HistoryItem } from '@/lib/feed/output-items'

export interface ToolRunOutcome {
  versionId: string | null
  isSelected: boolean
}

export interface ToolRunEntry {
  record: ToolRecord | null
  error: Error | null
  isDone: boolean
}

/**
 * Source metadata a run needs to appear in the panel footer and the Versions strip.
 */
export interface ToolRunMeta {
  recordId: string
  itemId: string
  kind: ToolKind
  label: string
  body: ToolCreateBody
}

interface ToolRunRequestBase {
  item: HistoryItem
}

export interface ToolCompleteParams<Request> {
  outcome: ToolRunOutcome
  records: ToolRecord[]
  requests: Request[]
}

/**
 * Run state and actions a tool hook hands to its panel.
 */
export interface ToolRunJob<Request extends ToolRunRequestBase> {
  isRunning: boolean
  progress: number | null
  run: (requests: Request[]) => Promise<void>
  cancel: (recordIds: readonly string[]) => Promise<void>
}
