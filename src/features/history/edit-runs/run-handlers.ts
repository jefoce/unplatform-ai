import { handleDismissMaskRun, handleRetryMaskRun } from '@/features/image-generator/retry-mask-run'
import type { ToolRunView } from '@/features/tools/tool-run-types'

import { handleDismissEditRun, handleRetryEditRun } from './edit-run-actions'
import { isVideoEditRun } from './edit-run-view'

const MASK_RUN_HANDLERS = {
  onRerun: handleRetryMaskRun,
  onDismiss: handleDismissMaskRun,
}

const EDIT_RUN_HANDLERS = {
  onRerun: handleRetryEditRun,
  onDismiss: handleDismissEditRun,
}

const NO_RUN_HANDLERS = {}

/**
 * Retry and Dismiss of a paid run. Tool runs bring their own.
 */
export function runHandlersOf(run: ToolRunView) {
  if (isVideoEditRun(run)) {
    return EDIT_RUN_HANDLERS
  }

  if (run.kind === 'mask') {
    return MASK_RUN_HANDLERS
  }

  return NO_RUN_HANDLERS
}
