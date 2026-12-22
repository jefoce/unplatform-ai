import { isNil } from 'lodash-es'

import type { MlxRepoCheck } from '@/core/mlx/check-types'

/** True when the check proved that the engine runs this model. */
export function isMlxProven(check: MlxRepoCheck | null): boolean {
  return check?.result !== 'unsupported' && check?.match?.isRunnable === true
}

/** Why there is nothing to download, or null when there is. */
export function mlxBlockReason(check: MlxRepoCheck | null): string | null {
  if (isNil(check)) {
    return null
  }

  if (!isNil(check.installedAs)) {
    return `You already have these files, as ${check.installedAs}.`
  }

  if (!isMlxProven(check) && isNil(check.fallback)) {
    return check.reason ?? 'The repo has no model weights.'
  }

  return null
}
