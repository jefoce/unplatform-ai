'use client'

import { isNil } from 'lodash-es'

import { Button } from '@/ui/Button'

import { isActiveActivity, toolActivityTextOf, useToolActivity } from './tool-activity-store'
import { ToolCancelButton } from './tool-cancel-button'
import type { ToolRunView } from './tool-run-status'

interface ToolActivityPrimaryProps {
  run: ToolRunView
  onCancel: () => void
}

function fallbackTextOf(run: ToolRunView): string {
  if (run.isWaiting) {
    return `Waiting for ${run.waitingFor ?? 'the running tool'}`
  }

  if (isNil(run.progress)) {
    return run.label
  }

  return `${run.label} ${String(Math.round(run.progress))}%`
}

/**
 * Primary action that reads the shared tool status while a run is active.
 */
export function ToolActivityPrimary(props: ToolActivityPrimaryProps) {
  const { run } = props
  const activity = useToolActivity({ toolKind: run.kind, recordId: run.recordId })
  const isIdle = !isActiveActivity(activity)
  let text = fallbackTextOf(run)

  if (!isIdle) {
    text = toolActivityTextOf({ activity, label: run.label })
  }

  return (
    <div data-tool-panel-footer data-tool-run className="flex items-center justify-end gap-2 pt-1">
      <Button size="md" variant="primary" className="min-w-20" data-tool-primary loading>
        {text}
      </Button>

      <ToolCancelButton label="Cancel" isDisabled={!run.canCancel} onCancel={props.onCancel} />
    </div>
  )
}
