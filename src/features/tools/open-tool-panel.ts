import type { ToolKind } from '@/core/edits/tool-availability'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'

import { useToolPanelRequestStore } from './tool-panel-request'

interface OpenToolPanelParams {
  itemId: string
  recordId: string
  versionId: string
  tool: ToolKind
}

/**
 * Opens the viewer at one version with the Tools pill on the requested panel.
 * The pill consumes the request on its first render.
 */
export function openToolPanel(params: OpenToolPanelParams): void {
  const { itemId, recordId, versionId, tool } = params
  const versions = useHistoryVersionStore.getState()

  versions.openVersion({ recordId, versionId })
  versions.requestToolsRun(recordId, versionId)
  useToolPanelRequestStore.getState().open({ recordId, tool })
  useHistoryViewerStore.getState().open(itemId)
}
