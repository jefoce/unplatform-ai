import 'server-only'

import { createLimiter, type Limiter } from '../sync/limiter'
import { getMaxRunning } from './endpoint-capacity'

function limitOf(instanceKey: string): () => number {
  return () => {
    return getMaxRunning(instanceKey)
  }
}

/**
 * Submit slots of one pack instance, shared by video, image and tool requests.
 * A slot is held until the pack returns a job id. The pack queues the job from there.
 */
export function instanceSubmitLimiter(instanceKey: string): Limiter {
  return createLimiter(`instanceCalls:${instanceKey}`, limitOf(instanceKey))
}

/**
 * Image runs of one pack instance. A slot is held until the images are saved,
 * so a long batch does not run out its deadline in the pack queue.
 */
export function instanceImageLimiter(instanceKey: string): Limiter {
  return createLimiter(`instanceImages:${instanceKey}`, limitOf(instanceKey))
}
