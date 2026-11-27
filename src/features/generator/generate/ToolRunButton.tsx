'use client'

import { isNil } from 'lodash-es'

import type { ToolKind } from '@/core/tools/tool-kind'
import {
  isActiveActivity,
  toolActivityTextOf,
  useToolActivity,
} from '@/features/tools/tool-activity-store'
import {
  activeToolRunsFor,
  cancelToolRun,
  type ToolRunView,
  useToolRunTick,
} from '@/features/tools/tool-run-status'
import { Button } from '@/ui/Button'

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
  let runs: ToolRunView[] = []

  if (!isNil(recordId)) {
    runs = activeToolRunsFor(recordId)
  }

  const run = runs.find((candidate) => {
    return candidate.kind === toolKind
  })

  const isRunning = !isNil(run) && isActiveActivity(activity)
  let text = label

  if (isRunning) {
    text = toolActivityTextOf({ activity, label: progressLabel })
  }

  const handleCancel = (): void => {
    if (!isNil(run)) {
      cancelToolRun(run.id)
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
