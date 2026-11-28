import type { RecordKind } from '../feed/grid-item'

/**
 * One file a tool runner wrote to the temp folder, as an absolute path.
 * Masks are temp files the output writer copies beside the result version.
 */
export interface ToolOutput {
  file: string
  kind: RecordKind
  width?: number
  height?: number
  label?: string
  hasAlpha?: boolean
  durationSec?: number
  masks?: string[]
  epUsed?: string
}
