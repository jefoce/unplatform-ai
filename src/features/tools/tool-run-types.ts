import type { ToolCreateBody } from '@/core/api/tools'
import type { PixelSize } from '@/core/media/geometry'
import type { ProviderKindId } from '@/core/providers/types'
import type { ToolBinding, ToolRecord, ToolSource } from '@/core/schemas/tool-record'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import {
  type ToolEngine,
  type ToolRecordOutcome,
  type ToolRole,
  type ToolStatus,
} from '@/core/tools/tool-types'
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
 * One run as the tool UI reads it. Built from the live entry on every read.
 */
export interface ToolRunView {
  id: string
  recordId: string
  itemId: string
  kind: ToolKind
  label: string
  status: ToolStatus
  progress: number | null
  etaSeconds: number | null
  waitingFor: string | null
  error: Error | null
  outcome: ToolRecordOutcome | null
  role: ToolRole
  engine: ToolEngine
  source: ToolSource
  inputs: ToolInputs
  binding: ToolBinding | null
  provider: ProviderKindId | null
  estimatedUsd: number | null
  size: PixelSize | null
  isDone: boolean
  isFailed: boolean
  isCancelled: boolean
  isWaiting: boolean
  isInterrupted: boolean
  canCancel: boolean
  graceNotBefore?: string
}

/**
 * Client-only source tile shown while a new-item run waits for its record.
 */
export interface ToolRunSourcePreview {
  thumbSrc: string
  label: string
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
  sourcePreview?: ToolRunSourcePreview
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
