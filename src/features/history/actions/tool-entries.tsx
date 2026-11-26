import type { ToolAvailability } from '@/core/edits/tool-availability'
import type { ToolKind } from '@/core/tools/tool-kind'
import { toolMenuItems } from '@/features/tools/tool-menu-items'

import type { MenuRow } from './MoreMenuContent'

interface ToolMenuRowsParams {
  availability: ToolAvailability
  onTool: (tool: ToolKind) => void
  isVideo: boolean
}

/**
 * Tools the current media kind supports, disabled with a reason when it applies.
 * Kinds that never apply are not listed at all.
 */
export function toolMenuRows(params: ToolMenuRowsParams): MenuRow[] {
  const { availability, onTool, isVideo } = params

  return toolMenuItems({ isVideo }).map((item) => {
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
}
