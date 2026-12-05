'use client'

import { isNil } from 'lodash-es'

import { progressPhaseOfRun, progressView } from '@/core/progress'
import { Button } from '@/ui/Button'
import { ProgressMark } from '@/ui/ProgressMark'

import { ToolCancelButton } from './tool-cancel-button'
import type { ToolFooterState } from './tool-footer-state'

interface ToolActivityPrimaryProps {
  state: ToolFooterState
  onCancel: () => void
}

/**
 * Active run row: Cancel on the left, progress on the right.
 * The text and the cancel state come from the shared tool activity.
 */
export function ToolActivityPrimary(props: ToolActivityPrimaryProps) {
  const { state } = props
  const isCancelDisabled = isNil(state.run) || !state.run.canCancel

  const phase = progressPhaseOfRun({
    status: state.run?.status ?? 'running',
    isWaiting: state.run?.isWaiting ?? false,
  })

  const view = progressView({ phase, progress: state.activity.percent ?? null })

  return (
    <div
      data-tool-panel-footer
      data-tool-run
      className="flex w-full items-center justify-between gap-2 pt-1"
    >
      <ToolCancelButton label="Cancel" isDisabled={isCancelDisabled} onCancel={props.onCancel} />
      <Button size="md" variant="primary" className="min-w-20" data-tool-primary disabled aria-busy>
        <ProgressMark view={view} size={16} label={state.run?.label ?? 'Tool progress'} />
        {state.text}
      </Button>
    </div>
  )
}
