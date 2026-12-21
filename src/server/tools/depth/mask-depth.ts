import 'server-only'

import { messageOf } from '@/core/errors'
import type { MaskDofDepthState } from '@/core/mask/composite-report'

import { createDepthSetup, depthAvailability } from '../blur-background/depth'
import type { DepthMap, RgbaImage } from '../blur-background/engine'

export interface MaskDepthRead {
  depth: DepthMap | null
  state: MaskDofDepthState
}

/**
 * Optional depth map for the Natural border band. Availability is checked
 * first so an uninstalled Depth model never creates a session or worker.
 */
export async function loadMaskDepth(source: RgbaImage): Promise<MaskDepthRead> {
  const availability = await depthAvailability()

  if (!availability.enabled) {
    return { depth: null, state: 'unavailable' }
  }

  try {
    const setup = await createDepthSetup()
    const depth = await setup.executor.run(source)

    return { depth, state: 'guarded' }
  } catch (error) {
    console.warn('[unplatform-ai] mask depth guard skipped', messageOf(error))

    return { depth: null, state: 'skipped' }
  }
}
