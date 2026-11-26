import 'server-only'

import { getMaxRunning } from '../services/endpoint-health'
import { createLimiter, type Limiter } from './limiter'

/**
 * Per-instance send limiter shared by video, image and tool sends.
 * The key is the same for every family, so one instance keeps one budget.
 */
export function instanceLimiter(instanceKey: string): Limiter {
  return createLimiter(`instanceCalls:${instanceKey}`, getMaxRunning(instanceKey))
}
