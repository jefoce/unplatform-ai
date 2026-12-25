import dynamic from 'next/dynamic'
import type { ComponentType } from 'react'

import type { ToolKind } from '@/core/tools/tool-kind'

import type { ToolPanelProps } from './types'

export interface ToolPanelEntry {
  Panel: ComponentType<ToolPanelProps>
}

const UpscalePanel = dynamic(() => {
  return import('../UpscalePanel').then((module) => {
    return module.UpscalePanel
  })
})

const MattingPopover = dynamic(() => {
  return import('../MattingPopover').then((module) => {
    return module.MattingPopover
  })
})

const RestorePanel = dynamic(() => {
  return import('../RestorePanel').then((module) => {
    return module.RestorePanel
  })
})

const BlurPanel = dynamic(() => {
  return import('../BlurPanel').then((module) => {
    return module.BlurPanel
  })
})

const SmoothPanel = dynamic(() => {
  return import('../SmoothPanel').then((module) => {
    return module.SmoothPanel
  })
})

const DepthPanel = dynamic(() => {
  return import('../DepthPanel').then((module) => {
    return module.DepthPanel
  })
})

/**
 * Tool panel per kind. Mask, Clean up and Grade open editors, so their entry is null.
 */
export const TOOL_PANELS: Record<ToolKind, ToolPanelEntry | null> = {
  upscale: { Panel: UpscalePanel },
  remove_background: { Panel: MattingPopover },
  clean_up: null,
  restore: { Panel: RestorePanel },
  blur_background: { Panel: BlurPanel },
  smooth_motion: { Panel: SmoothPanel },
  depth_map: { Panel: DepthPanel },
  grade: null,
  mask: null,
}
