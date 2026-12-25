import 'server-only'

import type { ToolOutput } from '@/core/tools/tool-output'
import { type TOOL_ROLES, type ToolRole } from '@/core/tools/tool-types'

import { runBlurBackgroundTool } from '../tools/blur-background/runner'
import { runCleanUpTool } from '../tools/clean-up/run'
import { runDepthMapTool } from '../tools/depth/runner'
import { runGradeTool } from '../tools/grade/run'
import { runMaskApplyTool } from '../tools/mask/apply'
import { runRemoveBackgroundTool } from '../tools/matting/run'
import { runRestoreTool } from '../tools/restore/run'
import { runSmoothMotionTool } from '../tools/smooth-motion/run'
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
  clean_up: runCleanUpTool,
  restore: runRestoreTool,
  blur_background: runBlurBackgroundTool,
  smooth_motion: runSmoothMotionTool,
  depth_map: runDepthMapTool,
  depth_map_video: runDepthMapTool,
  restore_video: runRestoreTool,
  grade: runGradeTool,
  grade_video: runGradeTool,
} satisfies Record<(typeof TOOL_ROLES)[number], LocalToolRunner>

export function localRunnerFor(role: ToolRole): LocalToolRunner | null {
  if (role === 'unknown') {
    return null
  }

  return LOCAL_TOOL_RUNNERS[role]
}
