import { Aperture, Eraser, Gauge, Paintbrush, Scissors, Sparkles, Wand2 } from 'lucide-react'
import type { ReactNode } from 'react'

import type {
  ToolAvailability,
  ToolAvailabilityState,
  ToolKind,
} from '@/core/edits/tool-availability'

export interface ToolMenuItem {
  kind: ToolKind
  label: string
  icon: ReactNode
}

const TOOL_MENU_ITEMS: readonly ToolMenuItem[] = [
  { kind: 'upscale', label: 'Upscale', icon: <Sparkles size={14} aria-hidden /> },
  {
    kind: 'remove_background',
    label: 'Remove background',
    icon: <Scissors size={14} aria-hidden />,
  },
  { kind: 'clean_up', label: 'Clean up', icon: <Eraser size={14} aria-hidden /> },
  { kind: 'restore', label: 'Restore', icon: <Wand2 size={14} aria-hidden /> },
  { kind: 'blur_background', label: 'Blur background', icon: <Aperture size={14} aria-hidden /> },
  { kind: 'mask', label: 'Mask', icon: <Paintbrush size={14} aria-hidden /> },
]

const VIDEO_KINDS: readonly ToolKind[] = ['upscale', 'remove_background', 'smooth_motion']

const SMOOTH_ITEM: ToolMenuItem = {
  kind: 'smooth_motion',
  label: 'Smooth motion',
  icon: <Gauge size={14} aria-hidden />,
}

interface ToolMenuItemsParams {
  isVideo: boolean
}

/**
 * Menu rows in display order for one media kind.
 * Video swaps the image-only rows for Smooth motion.
 */
export function toolMenuItems(params: ToolMenuItemsParams): ToolMenuItem[] {
  const { isVideo } = params

  if (!isVideo) {
    return [...TOOL_MENU_ITEMS]
  }

  return TOOL_MENU_ITEMS.filter((item) => {
    return VIDEO_KINDS.includes(item.kind)
  }).concat(SMOOTH_ITEM)
}

const ENABLED_TOOL = { enabled: true, reason: null } satisfies ToolAvailabilityState

/**
 * Every tool enabled, used before the stack for a record loads.
 */
export const ALL_ENABLED_TOOLS: ToolAvailability = {
  upscale: ENABLED_TOOL,
  remove_background: ENABLED_TOOL,
  clean_up: ENABLED_TOOL,
  restore: ENABLED_TOOL,
  blur_background: ENABLED_TOOL,
  smooth_motion: ENABLED_TOOL,
  mask: ENABLED_TOOL,
}
