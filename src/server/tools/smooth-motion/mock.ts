import 'server-only'

import type { RifeEngine } from './session'

export function isSmoothMotionMockMode(): boolean {
  return process.env.SMOOTH_MOTION_MOCK === '1'
}

/**
 * Copies the first frame at every timestep.
 * Frame count, fps and audio checks do not need a model.
 */
export const mockRifeEngine: RifeEngine = {
  async run(params) {
    return params.first
  },
}
