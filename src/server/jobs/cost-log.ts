import 'server-only'

import { isNil } from 'lodash-es'

import { type CostLike, costRatioOf } from '@/core/pricing/calibration'

export interface RunCostLogParams {
  kind: 'image' | 'video'
  id: string
  presetId: string
  cost: CostLike
}

/**
 * Builds one safe pricing line for a finished run, or null when no ratio exists.
 */
export function runCostLogLine(params: RunCostLogParams): string | null {
  const { kind, id, presetId, cost } = params
  const ratio = costRatioOf(cost)

  if (isNil(ratio)) {
    return null
  }

  return `[pricing] ${kind} ${id} actual ${cost.actualUsd} estimated ${cost.estimatedUsd} preset ${presetId} ratio ${ratio.toFixed(2)}x`
}

export function logFinishedRunCost(params: RunCostLogParams): void {
  const line = runCostLogLine(params)

  if (isNil(line)) {
    return
  }

  console.info(line)
}
