import type { ComponentType } from 'react'

import type { ToolKind } from '@/core/edits/tool-availability'

import { BlurPanel } from '../blur-panel'
import { MattingPopover } from '../matting-popover'
import { RestorePanel } from '../restore-panel'
import { SmoothPanel } from '../smooth-panel'
import { UpscalePanel } from '../upscale-panel'
import type { ToolPanelProps } from './types'

export interface ToolPanelEntry {
  title: string
  Panel: ComponentType<ToolPanelProps>
}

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
