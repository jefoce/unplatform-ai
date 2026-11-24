import type { ToolKind } from '@/core/edits/tool-availability'

interface OpenToolPanelParams {
  recordId: string
  versionId: string
  tool: ToolKind
}

/**
 * Opens the studio panel for one tool on an edit version.
 * Not implemented yet, the tools menu calls it once the panels land.
 */
export function openToolPanel(params: OpenToolPanelParams): void {
  throw new Error(`openToolPanel is not implemented for ${params.tool}`)
}
