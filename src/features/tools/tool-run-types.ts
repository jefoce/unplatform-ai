import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolKind } from '@/core/tools/tool-kind'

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
