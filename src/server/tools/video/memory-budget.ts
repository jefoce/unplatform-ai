import 'server-only'

import { TOOL_MEMORY_BUDGET_BYTES } from '@/core/constants'

/**
 * Shared tool memory budget from the free RAM a run reports.
 * The lower of the 1 GB cap and a quarter of free RAM.
 */
export function toolMemoryBudgetBytes(freeBytes: number): number {
  return Math.min(TOOL_MEMORY_BUDGET_BYTES, Math.floor(freeBytes / 4))
}
