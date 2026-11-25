import 'server-only'

import type { ToolOutput } from '@/core/schemas/tool-record'
import type { ToolRole } from '@/core/tools/tool-types'

import { runMaskApplyTool } from '../tools/mask/apply'
import { runRemoveBackgroundTool } from '../tools/matting/run'
import { runUpscaleTool } from '../tools/upscale/run'
import { runVideoTool } from '../tools/video/run-video'

interface LocalToolParams {
  id: string
  signal: AbortSignal
}

export type LocalToolRunner = (params: LocalToolParams) => Promise<ToolOutput[]>

function unsupportedRunner(role: ToolRole): LocalToolRunner {
  return async (): Promise<ToolOutput[]> => {
    throw new Error(`The ${role.replaceAll('_', ' ')} tool is not implemented yet`)
  }
}

/**
 * One runner per built-in role.
 * The queue only calls this map for `engine: builtin` records.
 */
export const LOCAL_TOOL_RUNNERS = {
  upscale: runUpscaleTool,
  remove_background: runRemoveBackgroundTool,
  upscale_video: runVideoTool,
  remove_background_video: runVideoTool,
  segment: unsupportedRunner('segment'),
  mask_apply: runMaskApplyTool,
  inpaint: unsupportedRunner('inpaint'),
  clean_up: unsupportedRunner('clean_up'),
  restore: unsupportedRunner('restore'),
  blur_background: unsupportedRunner('blur_background'),
  smooth_motion: unsupportedRunner('smooth_motion'),
} satisfies Record<ToolRole, LocalToolRunner>
