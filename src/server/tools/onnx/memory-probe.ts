import 'server-only'

import { availableMemoryBytes } from '../../system/available-memory'

let freeMemoryProbe: () => number | Promise<number> = availableMemoryBytes

/**
 * Replaces the live free-memory probe. Tests inject a fixed value so the
 * suite does not race the real machine memory.
 */
export function setFreeMemoryProbe(probe: () => number | Promise<number>): void {
  freeMemoryProbe = probe
}

export function readFreeMemory(): number | Promise<number> {
  return freeMemoryProbe()
}
