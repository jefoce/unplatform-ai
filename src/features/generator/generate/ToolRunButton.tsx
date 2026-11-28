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
import { Button } from '@/ui/Button'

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

interface ToolRunButtonProps {
  toolKind: ToolKind
  recordId: string | null
  label: string
  progressLabel: string
  isDisabled: boolean
  onRun: () => void
}

/**
 * Prompt-bar primary action for tool mode. Reads the shared activity key
 * so an active run shows its own progress and a Cancel button.
 */
export function ToolRunButton(props: ToolRunButtonProps) {
  const { toolKind, recordId, label, progressLabel, isDisabled } = props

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
  const isRunning = isActivityRunning || isUploadRunning
  const text = runText({ label, progressLabel, activity, run, uploadEntry })

  const handleCancel = (): void => {
    if (!isNil(run)) {
      cancelToolRun(run.id)

      return
    }

    if (!isNil(uploadRunId)) {
      cancelToolRun(uploadRunId)
    }
  }

  return (
    <div className="flex items-center justify-end gap-2">
      <Button
        variant="primary"
        size="md"
        data-tool-bar-primary
        loading={isRunning}
        disabled={isDisabled || isRunning}
        onClick={props.onRun}
      >
        {text}
      </Button>
      {isRunning && (
        <Button variant="secondary" size="md" onClick={handleCancel}>
          Cancel
        </Button>
      )}
    </div>
  )
}
