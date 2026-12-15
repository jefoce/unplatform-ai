// @ts-check
import os from 'node:os'

import { readPriorityMode } from './priority-mode.mjs'

const BELOW_NORMAL = os.constants.priority.PRIORITY_BELOW_NORMAL

/**
 * Message from a caught value in an engine module.
 * @param {unknown} error
 * @returns {string}
 */
function errorMessage(error) {
  if (error instanceof Error) {
    return error.message
  }

  return String(error)
}

// Linux nice is per thread, so the child lowers its main thread before any pool exists.
if (typeof process.send === 'function' && readPriorityMode() !== 'normal') {
  try {
    os.setPriority(process.pid, BELOW_NORMAL)
  } catch (error) {
    console.warn(
      `[unplatform-ai] engine ${String(process.pid)} keeps normal priority: ${errorMessage(error)}`,
    )
  }
}
