import { isNil } from 'lodash-es'

import { formatUsd } from '@/core/pricing/format'
import type { ToolEngine } from '@/core/tools/tool-types'
import { toastError } from '@/lib/notify'

import { runMeta, startToolRun } from './tool-run'
import { dismissToolRun } from './tool-run-status'

interface RetryConfirmParams {
  engine: ToolEngine
  label: string
  estimatedUsd: number | null
}

/**
 * Confirmation text for a paid retry, or null for a free builtin run.
 */
export function retryConfirmDescription(params: RetryConfirmParams): string | null {
  const { engine, label, estimatedUsd } = params

  if (engine === 'builtin') {
    return null
  }

  if (isNil(estimatedUsd)) {
    return `Retry ${label}?`
  }

  return `Retry ${label} for ~${formatUsd(estimatedUsd)}?`
}

/**
 * Starts the same request again and replaces the failed card with the new run.
 */
export function retryToolRun(id: string): void {
  const meta = runMeta.get(id)

  if (isNil(meta)) {
    return
  }

  void startToolRun(meta.body)
    .then(() => {
      dismissToolRun(id)
    })
    .catch(toastError)
}
