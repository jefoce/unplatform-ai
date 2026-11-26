'use client'

import { isNil } from 'lodash-es'

import { ProgressBar } from '@/ui/ProgressBar'

import type { ToolRunView } from './tool-run-status'

interface ToolRunBarProps {
  run: ToolRunView
}

/**
 * Waiting text, an indeterminate sweep, or the determinate progress bar.
 */
export function ToolRunBar(props: ToolRunBarProps) {
  const { run } = props

  if (run.isWaiting) {
    return (
      <p data-tool-run-waiting className="truncate text-xxs text-fg-3">
        Waiting for {run.waitingFor ?? 'the running tool'}
      </p>
    )
  }

  if (isNil(run.progress)) {
    return (
      <div
        role="progressbar"
        aria-label={`${run.label} progress`}
        className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
      >
        <div className="h-full w-1/3 animate-pulse rounded-full bg-accent" />
      </div>
    )
  }

  return <ProgressBar value={run.progress / 100} label={`${run.label} progress`} />
}
