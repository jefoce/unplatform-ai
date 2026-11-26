import dynamic from 'next/dynamic'
import type { ComponentType } from 'react'

import type { ToolKind } from '@/core/edits/tool-availability'

import type { ToolPanelProps } from './types'

export interface ToolPanelEntry {
  title: string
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

/**
 * Tool panel per kind. Mask and Clean up open editors and have no panel.
 */
export const TOOL_PANELS: Partial<Record<ToolKind, ToolPanelEntry>> = {
  upscale: { title: 'Upscale', Panel: UpscalePanel },
  remove_background: { title: 'Remove background', Panel: MattingPopover },
  restore: { title: 'Restore', Panel: RestorePanel },
  blur_background: { title: 'Blur background', Panel: BlurPanel },
  smooth_motion: { title: 'Smooth motion', Panel: SmoothPanel },
}
