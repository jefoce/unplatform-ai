import { isNil } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolActivity } from '@/core/tools/tool-activity'
import type { ToolKind } from '@/core/tools/tool-kind'
import { isRunActive, toolErrorText } from '@/core/tools/tool-types'

import { clearToolActivity, setToolActivity } from './tool-activity-store'

interface RunActivityEntry {
  record: ToolRecord | null
  error: Error | null
}

interface SyncRunActivityParams {
  toolKind: ToolKind
  recordId: string
  entry: RunActivityEntry
}

function runActivityOf(entry: RunActivityEntry): ToolActivity {
  const updatedAt = Date.now()

  if (!isNil(entry.error)) {
    return { phase: 'failed', message: entry.error.message, updatedAt }
  }

  const record = entry.record

  if (isNil(record)) {
    return { phase: 'idle', updatedAt }
  }

  if (record.status === 'failed') {
    return { phase: 'failed', message: toolErrorText(record.error), updatedAt }
  }

  if (record.status === 'waiting') {
    return {
      phase: 'waiting',
      position: record.queuePosition,
      message: record.waitingFor,
      updatedAt,
    }
  }

  if (isRunActive(record.status)) {
    // Saving writes the output, so its 100 is not progress the user can watch.
    if (record.status === 'saving') {
      return { phase: 'running', percent: undefined, updatedAt }
    }

    return { phase: 'running', percent: record.progress, etaSeconds: record.etaSeconds, updatedAt }
  }

  return { phase: 'idle', updatedAt }
}

/**
 * Copies one run's phase into the shared tool status store.
 */
export function syncToolRunActivity(params: SyncRunActivityParams): void {
  const { toolKind, recordId, entry } = params
  const activity = runActivityOf(entry)

  if (activity.phase === 'idle') {
    clearToolActivity({ toolKind, recordId })

    return
  }

  setToolActivity({ toolKind, recordId, activity })
}
