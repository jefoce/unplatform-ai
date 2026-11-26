import { Aperture, Eraser, Gauge, Paintbrush, Scissors, Sparkles, Wand2 } from 'lucide-react'
import type { ReactNode } from 'react'

import { type ToolAvailability, type ToolAvailabilityState } from '@/core/edits/tool-availability'
import { TOOL_CATALOG, toolKindsForMedia } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'

export interface ToolMenuItem {
  kind: ToolKind
  label: string
  icon: ReactNode
}

const TOOL_ICONS: Record<ToolKind, ReactNode> = {
  upscale: <Sparkles size={14} aria-hidden />,
  remove_background: <Scissors size={14} aria-hidden />,
  clean_up: <Eraser size={14} aria-hidden />,
  restore: <Wand2 size={14} aria-hidden />,
  blur_background: <Aperture size={14} aria-hidden />,
  smooth_motion: <Gauge size={14} aria-hidden />,
  mask: <Paintbrush size={14} aria-hidden />,
}

interface ToolMenuItemsParams {
  isVideo: boolean
}

/**
 * Menu rows in catalog order for one media kind.
 * The verb keeps Mask short, the one tool whose catalog label is longer.
 */
export function toolMenuItems(params: ToolMenuItemsParams): ToolMenuItem[] {
  const media = params.isVideo ? 'video' : 'image'
  const kinds = toolKindsForMedia(media)

  return kinds.map((kind) => {
    return { kind, label: TOOL_CATALOG[kind].verb, icon: TOOL_ICONS[kind] }
  })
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
