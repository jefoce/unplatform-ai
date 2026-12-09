import type { ToolKind } from './tool-kind'

export const TOOL_ACTIVITY_PHASES = ['idle', 'downloading', 'waiting', 'running', 'failed'] as const

export type ToolActivityPhase = (typeof TOOL_ACTIVITY_PHASES)[number]

export interface ToolActivity {
  phase: ToolActivityPhase
  percent?: number
  etaSeconds?: number
  position?: number
  message?: string
  updatedAt: number
}

interface ToolActivityKeyParams {
  toolKind: ToolKind
  recordId: string
}

/**
 * Stable key shared by the panel, Versions row and jobs popover.
 */
export function toolActivityKey(params: ToolActivityKeyParams): string {
  const { toolKind, recordId } = params

  return `${toolKind}:${recordId}`
}
