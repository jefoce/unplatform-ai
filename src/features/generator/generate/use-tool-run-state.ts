'use client'

import { isNil } from 'lodash-es'

import type { ToolActivity } from '@/core/tools/tool-activity'
import type { ToolKind } from '@/core/tools/tool-kind'
import {
  isActiveActivity,
  toolActivityTextOf,
  useToolActivity,
} from '@/features/tools/tool-activity-store'
import { runEntries, type ToolRunEntry } from '@/features/tools/tool-run'
import {
  activeToolRunsFor,
  cancelToolRun,
  type ToolRunView,
  useToolRunTick,
} from '@/features/tools/tool-run-status'

import { useBarToolRunId } from './bar-tool-run'

interface BarRunTextParams {
  entry: ToolRunEntry
  label: string
}

function barRunText(params: BarRunTextParams): string {
  const { entry, label } = params
  const record = entry.record

  if (isNil(record)) {
    return label
  }

  if (record.status === 'waiting') {
    if (isNil(record.waitingFor)) {
      return 'Waiting'
    }

    return `Waiting \u00b7 ${record.waitingFor}`
  }

  if (!isNil(record.progress)) {
    return `${label} ${String(record.progress)}%`
  }

  return label
}

function uploadRunIdOf(recordId: string | null, barRunId: string | null): string | null {
  if (!isNil(recordId)) {
    return null
  }

  return barRunId
}

function runEntryOf(runId: string | null): ToolRunEntry | null {
  if (isNil(runId)) {
    return null
  }

  return runEntries.get(runId) ?? null
}

interface RunTextParams {
  label: string
  progressLabel: string
  activity: ToolActivity
  run: ToolRunView | undefined
  uploadEntry: ToolRunEntry | null
}

function runText(params: RunTextParams): string {
  const { label, progressLabel, activity, run, uploadEntry } = params

  if (!isNil(run) && isActiveActivity(activity)) {
    return toolActivityTextOf({ activity, label: progressLabel })
  }

  if (!isNil(uploadEntry)) {
    return barRunText({ entry: uploadEntry, label: progressLabel })
  }

  return label
}

export interface ToolRunStateParams {
  toolKind: ToolKind
  recordId: string | null
  label: string
  progressLabel: string
}

export interface ToolRunState {
  isRunning: boolean
  text: string
  cancel: () => void
}

/**
 * Shared tool run state. Reads the activity key so an active run shows its
 * own progress and exposes the matching cancel action.
 */
export function useToolRunState(params: ToolRunStateParams): ToolRunState {
  const { toolKind, recordId, label, progressLabel } = params

  useToolRunTick()

  const activity = useToolActivity({ toolKind, recordId: recordId ?? '' })
  const barRunId = useBarToolRunId(toolKind)
  const uploadRunId = uploadRunIdOf(recordId, barRunId)
  const uploadEntry = runEntryOf(uploadRunId)

  let runs: ToolRunView[] = []

  if (!isNil(recordId)) {
    runs = activeToolRunsFor(recordId)
  }

  const run = runs.find((candidate) => {
    return candidate.kind === toolKind
  })

  const isActivityRunning = !isNil(run) && isActiveActivity(activity)
  const isUploadRunning = !isNil(uploadEntry) && !uploadEntry.isDone

  const cancel = (): void => {
    if (!isNil(run)) {
      cancelToolRun(run.id)

      return
    }

    if (!isNil(uploadRunId)) {
      cancelToolRun(uploadRunId)
    }
  }

  return {
    isRunning: isActivityRunning || isUploadRunning,
    text: runText({ label, progressLabel, activity, run, uploadEntry }),
    cancel,
  }
}
