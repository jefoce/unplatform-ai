'use client'

import { isNil } from 'lodash-es'

import type { ToolAvailability } from '@/core/edits/tool-availability'
import { type HistoryItem, isVideoItem } from '@/lib/feed/history-item'

import { type PanelKind, SOUND_PANEL } from './panel-kind'
import { TOOL_PANELS } from './panels/registry'
import type { ToolPanelLayout } from './panels/types'
import { SoundPanel } from './sound/SoundPanel'
import { ToolRunContext } from './tool-run-target'
import { ToolsMenu } from './ToolsMenu'

export const TOOLS_MENU = 'menu'

export type ToolsMode = typeof TOOLS_MENU | PanelKind

export interface ToolsPillPanelProps {
  item: HistoryItem
  mode: ToolsMode
  availability: ToolAvailability
  versionId: string | null
  layout?: ToolPanelLayout
  onSelectTool: (tool: PanelKind) => void
  onClose: () => void
}

/**
 * Stage Tools body: the tool menu, then the panel registered for the mode.
 */
export function ToolsPillPanel(props: ToolsPillPanelProps) {
  const { item, mode, versionId } = props

  if (mode === TOOLS_MENU) {
    return (
      <ToolsMenu
        isVideo={isVideoItem(item)}
        availability={props.availability}
        onSelect={props.onSelectTool}
      />
    )
  }

  if (mode === SOUND_PANEL) {
    const { recordId } = item
    const stageIds = [`version-${versionId ?? ''}`, `modal-${item.id}`]

    return <SoundPanel target={{ recordId, versionId }} stageIds={stageIds} />
  }

  const entry = TOOL_PANELS[mode]

  if (isNil(entry)) {
    return null
  }

  const Panel = entry.Panel

  return (
    <ToolRunContext.Provider
      value={{
        recordId: item.recordId,
        itemId: item.id,
        toolKind: mode,
        onClose: props.onClose,
      }}
    >
      <Panel item={item} versionId={versionId} layout={props.layout} onClose={props.onClose} />
    </ToolRunContext.Provider>
  )
}
