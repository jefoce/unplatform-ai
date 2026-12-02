'use client'

import { isNil } from 'lodash-es'
import { CircleAlert, RotateCcw, X } from 'lucide-react'
import type { ReactNode } from 'react'

import type { ToolActivity } from '@/core/tools/tool-activity'
import { TOOL_STOPPED_MESSAGE } from '@/core/tools/tool-types'
import { isActiveActivity, useToolActivity } from '@/features/tools/tool-activity-store'
import { dismissToolRun, type ToolRunView } from '@/features/tools/tool-run-status'
import { rerunToolRun } from '@/features/tools/tool-run-stopped'
import { cn } from '@/lib/cn'
import { toastError } from '@/lib/notify'
import { Button } from '@/ui/Button'
import { ProgressRing } from '@/ui/ProgressRing'
import { Spinner } from '@/ui/Spinner'

interface EditStripRunRowProps {
  run: ToolRunView
  fromNumber: number
  isCurrent: boolean
  onOpen: (runId: string) => void
  onCancel: (id: string) => void
}

function detailOf(run: ToolRunView, fromNumber: number): string {
  if (run.isInterrupted) {
    return TOOL_STOPPED_MESSAGE
  }

  if (run.isWaiting) {
    return `Waiting for ${run.waitingFor ?? 'the running tool'}`
  }

  if (isNil(run.progress)) {
    return `from V${String(fromNumber)}`
  }

  return `from V${String(fromNumber)} · ${String(Math.round(run.progress))}%`
}

function activityDetailOf(activity: ToolActivity, fromNumber: number): string {
  const source = `from V${String(fromNumber)}`

  if (activity.phase === 'waiting') {
    return `Waiting · ${source}`
  }

  if (isNil(activity.percent)) {
    return source
  }

  return `${source} · ${String(Math.round(activity.percent))}%`
}

function thumbOf(run: ToolRunView, progress: number | null): ReactNode {
  if (run.isInterrupted) {
    return <CircleAlert size={14} className="text-danger" aria-hidden />
  }

  if (!isNil(progress)) {
    return <ProgressRing value={progress} size={18} label={`${run.label} progress`} />
  }

  return <Spinner size={14} />
}

/**
 * Placeholder row for a run that has not written its version yet.
 */
export function EditStripRunRow(props: EditStripRunRowProps) {
  const { run, fromNumber, isCurrent } = props
  const activity = useToolActivity({ toolKind: run.kind, recordId: run.recordId })
  const isIdle = !isActiveActivity(activity)
  let detail = detailOf(run, fromNumber)

  if (!isIdle && !run.isInterrupted) {
    detail = activityDetailOf(activity, fromNumber)
  }

  let progress = run.progress

  if (!isIdle && !isNil(activity.percent)) {
    progress = activity.percent
  }

  const thumb = thumbOf(run, progress)

  const handleOpen = () => {
    props.onOpen(run.id)
  }

  const handleRerun = () => {
    void rerunToolRun(run.id).catch(toastError)
  }

  const handleClose = () => {
    if (run.isInterrupted) {
      dismissToolRun(run.id)

      return
    }

    props.onCancel(run.id)
  }

  const cancelLabel = run.isInterrupted ? `Dismiss ${run.label}` : `Cancel ${run.label}`

  return (
    <li
      data-edit-run={run.id}
      data-edit-status={run.status}
      data-edit-run-current={Boolean(isCurrent)}
      className={cn(
        'flex items-center gap-1.5 rounded-control px-2 py-1',
        isCurrent && 'bg-hover-strong',
      )}
    >
      <button
        type="button"
        aria-label={`View ${run.label} run`}
        data-run-open=""
        onClick={handleOpen}
        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
      >
        <div
          data-version-thumb
          className="relative flex size-7 shrink-0 items-center justify-center rounded-chip bg-surface-2"
        >
          {thumb}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-fg">{run.label}</p>
          <p className="truncate text-xxs text-fg-3">{detail}</p>
        </div>
      </button>

      {run.isInterrupted && (
        <Button
          size="sm"
          variant="ghost"
          className="size-7 px-0 text-fg-2"
          aria-label={`Run again ${run.label}`}
          onClick={handleRerun}
        >
          <RotateCcw size={14} aria-hidden />
        </Button>
      )}

      <Button
        size="sm"
        variant="ghost"
        className="size-7 px-0 text-fg-2"
        aria-label={cancelLabel}
        onClick={handleClose}
      >
        <X size={14} aria-hidden />
      </Button>
    </li>
  )
}
