import 'server-only'

import { isNil } from 'lodash-es'

export interface FramePart {
  fromSec: number
  frameCount: number
  fps: number
}

interface FramePace {
  fps?: number
  part?: FramePart
}

/** The way frames are read, also for counting them. */
export function paceArgs(params: FramePace): string[] {
  const { fps, part } = params

  if (isNil(part) && isNil(fps)) {
    return ['-fps_mode', 'passthrough']
  }

  if (isNil(part)) {
    return ['-r', String(fps), '-fps_mode', 'cfr']
  }

  return ['-r', String(part.fps), '-fps_mode', 'cfr', '-frames:v', String(part.frameCount)]
}
