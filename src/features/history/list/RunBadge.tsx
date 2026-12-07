'use client'

import { isNil } from 'lodash-es'

import { isRunActive } from '@/core/tools/tool-types'
import type { ToolRunView } from '@/features/tools/tool-run-status'
import { cn } from '@/lib/cn'

import { toolRunStatusView } from '../status/status-view'
import { StatusPill } from '../status/StatusPill'

interface RunBadgeProps {
  run: ToolRunView | undefined
  selectedRun: ToolRunView | undefined
  className: string
}

/**
 * Compact run marker kept over a card while another version is selected.
 * The full overlay owns the selected run, so this stays out of its way.
 */
export function RunBadge(props: RunBadgeProps) {
  const { run, selectedRun, className } = props

  if (isNil(run) || !isNil(selectedRun) || !isRunActive(run.status)) {
    return null
  }

  const view = toolRunStatusView(run)

  return (
    <div data-run-badge={run.id} className={cn('absolute z-20', className)}>
      <StatusPill
        label={view.label}
        help={view.help}
        tone={view.tone}
        isLabelVisible
        progress={view.progressPercent}
        progressPhase={view.progressPhase}
      />
    </div>
  )
}
