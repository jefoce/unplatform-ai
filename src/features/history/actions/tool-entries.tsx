import type { ToolAvailability } from '@/core/edits/tool-availability'
import { type PanelKind, SOUND_PANEL } from '@/features/tools/panel-kind'
import { SOUND_ITEM } from '@/features/tools/sound/sound-panel-item'
import { toolMenuItems } from '@/features/tools/tool-menu-items'

import type { MenuRow } from './MoreMenuContent'

interface ToolMenuRowsParams {
  availability: ToolAvailability
  onTool: (tool: PanelKind) => void
  isVideo: boolean
}

/**
 * Tools the current media kind supports, disabled with a reason when it applies.
 * Kinds that never apply are not listed at all.
 */
export function toolMenuRows(params: ToolMenuRowsParams): MenuRow[] {
  const { availability, onTool, isVideo } = params

  const rows: MenuRow[] = toolMenuItems({ isVideo }).map((item) => {
    const state = availability[item.kind]

    return {
      key: item.kind,
      label: item.label,
      icon: item.icon,
      isDisabled: !state.enabled,
      reason: state.reason,
      onSelect: onTool.bind(null, item.kind),
    }
  })

  if (isVideo) {
    rows.push({
      key: SOUND_PANEL,
      label: SOUND_ITEM.label,
      icon: SOUND_ITEM.icon,
      onSelect: onTool.bind(null, SOUND_PANEL),
    })
  }

  return rows
}
