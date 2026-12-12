import 'server-only'

import { isDemoMode } from '../../config/mock-mode'
import type { RifeEngine } from './session'

export function isSmoothMotionMockMode(): boolean {
  return isDemoMode() || process.env.SMOOTH_MOTION_MOCK === '1'
}

/**
 * Copies the first frame at every timestep.
 * Frame count, fps and audio checks do not need a model.
 */
export const mockRifeEngine: RifeEngine = {
  async run(params) {
    return params.first
  },
  abort() {
    // The mock copies frames synchronously and spawns no worker.
  },
  release() {
    // The mock holds no frame buffers between calls.
  },
  bufferedBytes() {
    return 0
  },
}
