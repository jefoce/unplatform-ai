import type { RecordKind } from '../feed/grid-item'

/**
 * One file a tool runner wrote to the temp folder, as an absolute path.
 */
export interface ToolOutput {
  file: string
  kind: RecordKind
  width?: number
  height?: number
  label?: string
}
