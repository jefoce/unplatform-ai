'use client'

import { isNil } from 'lodash-es'

import { ToolCancelButton } from './tool-cancel-button'
import { ToolRunBar } from './tool-run-bar'
import type { ToolRunView } from './tool-run-status'

interface ToolRunProgressProps {
  run: ToolRunView
  onCancel: () => void
}

/**
 * Tool label, progress bar and Cancel while a run is active or waiting.
 */
export function ToolRunProgress(props: ToolRunProgressProps) {
  const { run } = props
  let percent: number | null = null

  if (!isNil(run.progress)) {
    percent = Math.round(run.progress)
  }

  return (
    <div data-tool-panel-footer data-tool-run className="flex items-center gap-2 pt-1">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className="truncate text-xs text-fg">{run.label}</p>
          {!isNil(percent) && (
            <span className="shrink-0 text-xxs text-fg-3 tabular-nums">{String(percent)}%</span>
          )}
        </div>

        <ToolRunBar run={run} />
      </div>

      <ToolCancelButton label="Cancel" isDisabled={!run.canCancel} onCancel={props.onCancel} />
    </div>
  )
}
