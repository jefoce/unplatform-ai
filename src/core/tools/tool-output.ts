import type { RecordKind } from '../feed/grid-item'

interface ToolOutputBase {
  kind: RecordKind
  width?: number
  height?: number
  label?: string
  hasAlpha?: boolean
  durationSec?: number
  epUsed?: string
}

/**
 * One file a tool runner wrote to the temp folder, as an absolute path.
 * Masks are temp files the output writer copies beside the result version.
 */
interface FileToolOutput extends ToolOutputBase {
  file: string
  masks?: string[]
}

/**
 * One encoded result still in memory.
 * The output writer stores it once, straight into its final place.
 */
export interface BytesToolOutput extends ToolOutputBase {
  data: Uint8Array
  ext: string
  maskData?: Uint8Array
}

export type ToolOutput = FileToolOutput | BytesToolOutput
