import { isNil } from 'lodash-es'

import type { ToolKind } from '@/core/edits/tool-availability'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'

import { useToolPanelRequestStore } from './tool-panel-request'

interface OpenToolPanelParams {
  itemId: string
  recordId: string
  versionId: string | null
  tool: ToolKind
}

/**
 * Opens the viewer at one version with the Tools pill on the requested panel.
 * The pill consumes the request on its first render.
 */
export function openToolPanel(params: OpenToolPanelParams): void {
  const { itemId, recordId, versionId, tool } = params
  const versions = useHistoryVersionStore.getState()

  if (!isNil(versionId)) {
    versions.openVersion({ recordId, versionId })
  }

  versions.requestToolsRun(recordId, versionId)
  useHistoryViewerStore.getState().open(itemId)

  // The viewer dialog takes focus on open. Deliver the request after that
  // focus move so the popover does not treat it as an outside interaction.
  window.setTimeout(() => {
    useToolPanelRequestStore.getState().open({ recordId, tool })
  }, 0)
}
