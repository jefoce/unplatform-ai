import { isNil } from 'lodash-es'

import type { RecordKind } from '@/core/feed/grid-item'
import type { ToolKind } from '@/core/tools/tool-kind'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'

import { useToolPanelRequestStore } from './tool-panel-request'

interface OpenToolPanelParams {
  itemId: string
  kind: RecordKind
  recordId: string
  versionId: string | null
  tool: ToolKind
}

/**
 * Opens the viewer at one version with the Tools pill on the requested panel.
 * The pill consumes the request on its first render.
 */
export function openToolPanel(params: OpenToolPanelParams): void {
  const { itemId, kind, recordId, versionId, tool } = params
  const versions = useHistoryVersionStore.getState()

  if (!isNil(versionId)) {
    versions.openVersion({ recordId, versionId })
  }

  versions.requestToolsRun(recordId, versionId)
  useHistoryViewerStore.getState().openRecord({ id: itemId, kind })

  // The viewer dialog takes focus on open. Deliver the request after that
  // focus move so the popover does not treat it as an outside interaction.
  window.setTimeout(() => {
    useToolPanelRequestStore.getState().open({ recordId, tool })
  }, 0)
}
