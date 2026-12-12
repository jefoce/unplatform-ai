'use client'

import { isNil } from 'lodash-es'
import { CircleAlert, Info, RotateCcw, X } from 'lucide-react'
import type { ReactNode } from 'react'

import { progressPhaseOfRun, type ProgressView, progressView } from '@/core/progress'
import { RESTORE_NO_FACES_ROW } from '@/core/tools/restore-gate'
import type { ToolActivity } from '@/core/tools/tool-activity'
import { TOOL_STOPPED_MESSAGE } from '@/core/tools/tool-types'
import { isActiveActivity, useToolActivity } from '@/features/tools/tool-activity-store'
import { dismissToolRun } from '@/features/tools/tool-run-status'
import { rerunToolRun } from '@/features/tools/tool-run-stopped'
import type { ToolRunView } from '@/features/tools/tool-run-types'
import { cn } from '@/lib/cn'
import { formatEtaShort } from '@/lib/format'
import { toastError } from '@/lib/notify'
import { Button } from '@/ui/Button'
import { ProgressMark } from '@/ui/ProgressMark'

import { EditStripRunPrice } from './EditStripRunPrice'
import { EditStripRunSettings } from './EditStripRunSettings'

interface EditStripRunRowProps {
  run: ToolRunView
  fromNumber: number
  isCurrent: boolean
  onOpen: (runId: string) => void
  onCancel: (id: string) => void
  onRerun?: (id: string) => void
  onDismiss?: (id: string) => void
}

interface DetailParams {
  run: ToolRunView
  fromNumber: number
  view: ProgressView
}

interface ActivityDetailParams {
  activity: ToolActivity
  fromNumber: number
  view: ProgressView
}

interface DetailPercentParams {
  fromNumber: number
  view: ProgressView
  etaSeconds: number | null | undefined
}

function detailWithPercent(params: DetailPercentParams): string {
  const { fromNumber, view, etaSeconds } = params
  const source = `from V${String(fromNumber)}`

  if (view.kind === 'spinner') {
    return source
  }

  if (isNil(etaSeconds)) {
    return `${source} · ${String(Math.round(view.value))}%`
  }

  return `${source} · ${String(Math.round(view.value))}% · ${formatEtaShort(etaSeconds)}`
}

function detailOf(params: DetailParams): string {
  const { run, fromNumber, view } = params

  if (run.isInterrupted) {
    return TOOL_STOPPED_MESSAGE
  }

  if (run.outcome === 'no-faces') {
    return RESTORE_NO_FACES_ROW
  }

  if (run.isFailed) {
    return run.error?.message ?? 'Run failed'
  }

  if (run.isWaiting) {
    return `Waiting for ${run.waitingFor ?? 'the running tool'}`
  }

  return detailWithPercent({ fromNumber, view, etaSeconds: run.etaSeconds })
}

function activityDetailOf(params: ActivityDetailParams): string {
  const { activity, fromNumber, view } = params

  if (activity.phase === 'waiting') {
    return `Waiting · from V${String(fromNumber)}`
  }

  return detailWithPercent({ fromNumber, view, etaSeconds: activity.etaSeconds })
}

function thumbOf(run: ToolRunView, view: ProgressView): ReactNode {
  if (run.isInterrupted || run.isFailed) {
    return <CircleAlert size={14} className="text-danger" aria-hidden />
  }

  if (run.outcome === 'no-faces') {
    return <Info size={14} className="text-fg-2" aria-hidden />
  }

  return <ProgressMark view={view} size={18} label={`${run.label} progress`} />
}

function isDismissableRun(run: ToolRunView): boolean {
  return run.isInterrupted || run.isFailed || run.outcome === 'no-faces'
}

function isRerunnableRun(run: ToolRunView): boolean {
  return run.isInterrupted || run.isFailed
}

function rerunLabelOf(run: ToolRunView): string {
  if (run.isFailed && !run.isInterrupted) {
    return `Retry ${run.label}`
  }

  return `Run again ${run.label}`
}

function closeLabelOf(run: ToolRunView): string {
  if (isDismissableRun(run)) {
    return `Dismiss ${run.label}`
  }

  return `Cancel ${run.label}`
}

interface CloseRunParams {
  run: ToolRunView
  onCancel: (id: string) => void
  onDismiss?: (id: string) => void
}

function closeRun(params: CloseRunParams): void {
  const { run, onCancel, onDismiss } = params

  if (isDismissableRun(run)) {
    if (!isNil(onDismiss)) {
      onDismiss(run.id)

      return
    }

    dismissToolRun(run.id)

    return
  }

  onCancel(run.id)
}

function rerunRun(run: ToolRunView, onRerun?: (id: string) => void): void {
  if (!isNil(onRerun)) {
    onRerun(run.id)

    return
  }

  void rerunToolRun(run.id).catch(toastError)
}

/**
 * Placeholder row for a run that has not written its version yet.
 */
export function EditStripRunRow(props: EditStripRunRowProps) {
  const { run, fromNumber, isCurrent } = props
  const activity = useToolActivity({ toolKind: run.kind, recordId: run.recordId })
  const isIdle = !isActiveActivity(activity)
  const phase = progressPhaseOfRun({ status: run.status, isWaiting: run.isWaiting })
  let progress = run.progress

  if (!isIdle && !isNil(activity.percent)) {
    progress = activity.percent
  }

  const view = progressView({ phase, progress })
  let detail = detailOf({ run, fromNumber, view })

  if (!isIdle && !run.isInterrupted && !run.isFailed && run.outcome !== 'no-faces') {
    detail = activityDetailOf({ activity, fromNumber, view })
  }

  const thumb = thumbOf(run, view)

  const handleOpen = () => {
    props.onOpen(run.id)
  }

  const handleRerun = () => {
    rerunRun(run, props.onRerun)
  }

  const handleClose = () => {
    closeRun({ run, onCancel: props.onCancel, onDismiss: props.onDismiss })
  }

  const isRerunnable = isRerunnableRun(run)
  const cancelLabel = closeLabelOf(run)
  const rerunLabel = rerunLabelOf(run)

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
          <EditStripRunSettings run={run} />
        </div>
      </button>

      <EditStripRunPrice run={run} />

      {isRerunnable && (
        <Button
          size="sm"
          variant="ghost"
          className="size-7 px-0 text-fg-2"
          aria-label={rerunLabel}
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
