import { isNil } from 'lodash-es'

import type { MlxRepoCheck } from '@/core/mlx/check-types'

const NOT_RUNNABLE = 'The engine recognizes this model, but cannot run it yet.'
const HIDDEN = 'Audio models are not available in the app yet.'

/** Why the repo cannot be added, or null when it can. */
export function mlxBlockReason(check: MlxRepoCheck | null): string | null {
  if (isNil(check)) {
    return null
  }

  const { match } = check

  if (check.result === 'unsupported' || isNil(match)) {
    return check.reason ?? 'This model is not supported.'
  }

  if (match.isHidden) {
    return HIDDEN
  }

  if (!match.isRunnable) {
    return NOT_RUNNABLE
  }

  return null
}
