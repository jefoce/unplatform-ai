'use client'

import { isNil } from 'lodash-es'

import { runEntries } from './tool-run'
import type { ToolRunEntry } from './tool-run-types'

const claimedEntries = new WeakSet<ToolRunEntry>()

/**
 * True once the run's record was seen, so its placeholder never returns.
 */
export function isToolRunEntryClaimed(
  runId: string,
  loadedRecordIds: ReadonlySet<string>,
): boolean {
  const entry = runEntries.get(runId)

  if (isNil(entry)) {
    return false
  }

  if (loadedRecordIds.has(runId)) {
    claimedEntries.add(entry)
  }

  return claimedEntries.has(entry)
}
