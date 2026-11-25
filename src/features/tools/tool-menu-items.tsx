import { Aperture, Eraser, Gauge, Paintbrush, Scissors, Sparkles, Wand2 } from 'lucide-react'
import type { ReactNode } from 'react'

import {
  TOOL_KINDS,
  type ToolAvailability,
  type ToolAvailabilityState,
  type ToolKind,
} from '@/core/edits/tool-availability'

export interface ToolMenuItem {
  kind: ToolKind
  label: string
  icon: ReactNode
}

interface ToolLook {
  label: string
  icon: ReactNode
}

const TOOL_LOOKS: Record<ToolKind, ToolLook> = {
  upscale: { label: 'Upscale', icon: <Sparkles size={14} aria-hidden /> },
  remove_background: { label: 'Remove background', icon: <Scissors size={14} aria-hidden /> },
  clean_up: { label: 'Clean up', icon: <Eraser size={14} aria-hidden /> },
  restore: { label: 'Restore', icon: <Wand2 size={14} aria-hidden /> },
  blur_background: { label: 'Blur background', icon: <Aperture size={14} aria-hidden /> },
  smooth_motion: { label: 'Smooth motion', icon: <Gauge size={14} aria-hidden /> },
  mask: { label: 'Mask', icon: <Paintbrush size={14} aria-hidden /> },
}

const IMAGE_KINDS = TOOL_KINDS.filter((kind) => {
  return kind !== 'smooth_motion'
})

const VIDEO_KINDS: readonly ToolKind[] = ['upscale', 'remove_background', 'smooth_motion']

interface ToolMenuItemsParams {
  isVideo: boolean
}

/**
 * Menu rows in display order for one media kind.
 * Video keeps only the kinds it supports.
 */
export function toolMenuItems(params: ToolMenuItemsParams): ToolMenuItem[] {
  const { isVideo } = params

  const kinds = isVideo ? VIDEO_KINDS : IMAGE_KINDS

  return kinds.map((kind) => {
    const look = TOOL_LOOKS[kind]

    return { kind, label: look.label, icon: look.icon }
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
