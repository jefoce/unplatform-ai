import { Blend, Eraser, History, Paintbrush, Scissors, Sparkles, Wind } from 'lucide-react'
import type { ReactNode } from 'react'

import { TOOL_KINDS, type ToolAvailability, type ToolKind } from '@/core/edits/tool-availability'

import type { MenuRow } from './MoreMenuContent'

interface ToolLook {
  label: string
  icon: ReactNode
}

const TOOL_LOOKS: Record<ToolKind, ToolLook> = {
  upscale: { label: 'Upscale', icon: <Sparkles size={14} aria-hidden /> },
  remove_background: { label: 'Remove background', icon: <Scissors size={14} aria-hidden /> },
  clean_up: { label: 'Clean up', icon: <Eraser size={14} aria-hidden /> },
  restore: { label: 'Restore', icon: <History size={14} aria-hidden /> },
  blur_background: { label: 'Blur background', icon: <Blend size={14} aria-hidden /> },
  smooth_motion: { label: 'Smooth motion', icon: <Wind size={14} aria-hidden /> },
  mask: { label: 'Mask', icon: <Paintbrush size={14} aria-hidden /> },
}

/**
 * Every tool as a menu row, disabled with its reason instead of hidden.
 */
export function toolMenuRows(
  availability: ToolAvailability,
  onTool: (tool: ToolKind) => void,
): MenuRow[] {
  return TOOL_KINDS.map((tool) => {
    const look = TOOL_LOOKS[tool]
    const state = availability[tool]

    return {
      key: tool,
      label: look.label,
      icon: look.icon,
      isDisabled: !state.enabled,
      reason: state.reason,
      onSelect: onTool.bind(null, tool),
    }
  })
}
