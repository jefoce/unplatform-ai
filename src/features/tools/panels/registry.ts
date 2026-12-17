import dynamic from 'next/dynamic'
import type { ComponentType } from 'react'

import type { ToolKind } from '@/core/tools/tool-kind'

import type { ToolPanelProps } from './types'

export interface ToolPanelEntry {
  Panel: ComponentType<ToolPanelProps>
}

const UpscalePanel = dynamic(() => {
  return import('../upscale-panel').then((module) => {
    return module.UpscalePanel
  })
})

const MattingPopover = dynamic(() => {
  return import('../matting-popover').then((module) => {
    return module.MattingPopover
  })
})

const RestorePanel = dynamic(() => {
  return import('../restore-panel').then((module) => {
    return module.RestorePanel
  })
})

const BlurPanel = dynamic(() => {
  return import('../blur-panel').then((module) => {
    return module.BlurPanel
  })
})

const SmoothPanel = dynamic(() => {
  return import('../smooth-panel').then((module) => {
    return module.SmoothPanel
  })
})

const DepthPanel = dynamic(() => {
  return import('../depth-panel').then((module) => {
    return module.DepthPanel
  })
})

/**
 * Tool panel per kind. Mask and Clean up open editors, so their entry is null.
 */
export const TOOL_PANELS: Record<ToolKind, ToolPanelEntry | null> = {
  upscale: { Panel: UpscalePanel },
  remove_background: { Panel: MattingPopover },
  clean_up: null,
  restore: { Panel: RestorePanel },
  blur_background: { Panel: BlurPanel },
  smooth_motion: { Panel: SmoothPanel },
  depth_map: { Panel: DepthPanel },
  mask: null,
}
