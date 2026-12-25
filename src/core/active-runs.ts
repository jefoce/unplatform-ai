import { MLX_MAX_ACTIVE } from './mlx/run-limits'
import { isLocalPreset } from './submit-state'

interface ActiveRunInput {
  presetId: string
}

interface ActiveRun {
  input: ActiveRunInput
}

export function localRunCount(active: readonly ActiveRun[]): number {
  return active.filter((record) => {
    return isLocalPreset(record.input.presetId)
  }).length
}

interface ActiveLimitParams {
  presetId: string
  active: readonly ActiveRun[]
  cloudMax: number
}

export interface ActiveLimit {
  count: number
  max: number
}

/** Local and cloud runs have separate limits, so neither can block the other. */
export function activeLimitFor(params: ActiveLimitParams): ActiveLimit {
  const { presetId, active, cloudMax } = params
  const local = localRunCount(active)

  if (isLocalPreset(presetId)) {
    return { count: local, max: MLX_MAX_ACTIVE }
  }

  return { count: active.length - local, max: cloudMax }
}
