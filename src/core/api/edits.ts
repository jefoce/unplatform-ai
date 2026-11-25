import type { ToolEdgeMode } from '../tools/tool-inputs'

/**
 * Detached version response, the stack keeps its record id.
 */
export interface DetachEditVersionResult {
  recordId: string
}

/**
 * Rebuilt alpha version after a stored mask edit.
 */
export interface EditVersionEdgeResult {
  file: string
  edge: ToolEdgeMode
}
