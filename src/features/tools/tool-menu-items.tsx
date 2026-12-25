import {
  Aperture,
  Eraser,
  Gauge,
  Layers,
  Paintbrush,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from 'lucide-react'
import type { ReactNode } from 'react'

import { type ToolAvailability, type ToolAvailabilityState } from '@/core/edits/tool-availability'
import { TOOL_CATALOG, toolKindsForMedia } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'

export interface ToolMenuItem {
  kind: ToolKind
  label: string
  icon: ReactNode
}

const TOOL_ICON_COMPONENTS = {
  upscale: Sparkles,
  remove_background: Scissors,
  clean_up: Eraser,
  restore: Wand2,
  blur_background: Aperture,
  smooth_motion: Gauge,
  depth_map: Layers,
  grade: SlidersHorizontal,
  mask: Paintbrush,
} satisfies Record<ToolKind, typeof Sparkles>

/**
 * One icon per tool, shared by every menu that lists tools.
 */
export function toolIcon(kind: ToolKind, size: number): ReactNode {
  const Icon = TOOL_ICON_COMPONENTS[kind]

  return <Icon size={size} aria-hidden />
}

interface ToolMenuItemsParams {
  isVideo: boolean
}

/**
 * Menu rows in catalog order for one media kind.
 * The verb keeps Mask short, the one tool whose catalog label is longer.
 * Grade has a button of its own next to every one of these menus.
 */
export function toolMenuItems(params: ToolMenuItemsParams): ToolMenuItem[] {
  const media = params.isVideo ? 'video' : 'image'

  const kinds = toolKindsForMedia(media).filter((kind) => {
    return kind !== 'grade'
  })

  return kinds.map((kind) => {
    return { kind, label: TOOL_CATALOG[kind].verb, icon: toolIcon(kind, 14) }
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
  depth_map: ENABLED_TOOL,
  grade: ENABLED_TOOL,
  mask: ENABLED_TOOL,
}
