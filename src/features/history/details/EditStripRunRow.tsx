'use client'

import { isNil } from 'lodash-es'
import { RotateCcw, X } from 'lucide-react'

import { canCancelRun, graceDelayMs, type RunCancelKind } from '@/core/submit-state'
import { ErrorDetailsPopover } from '@/features/shared/ErrorDetailsPopover'
import { useToolActivity } from '@/features/tools/tool-activity-store'
import { dismissToolRun } from '@/features/tools/tool-run-status'
import { rerunToolRun } from '@/features/tools/tool-run-stopped'
import type { ToolRunView } from '@/features/tools/tool-run-types'
import { cn } from '@/lib/cn'
import { toastError } from '@/lib/notify'
import { useNow } from '@/lib/use-now'
import { Button } from '@/ui/Button'

import { rowViewOf, runFriendlyError } from './edit-strip-run-view'
import { EditStripRunSettings } from './EditStripRunSettings'
import { EditStripRunText } from './EditStripRunText'

interface EditStripRunRowProps {
  run: ToolRunView
  fromNumber: number
  isCurrent: boolean
  onOpen: (runId: string) => void
  onCancel: (id: string) => void
  onRerun?: (id: string) => void
  onDismiss?: (id: string) => void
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

interface RunClose {
  isRerunnable: boolean
  cancelLabel: string
  canClose: boolean
}

function cancelKindOf(run: ToolRunView): RunCancelKind {
  if (run.kind === 'mask') {
    return 'mask'
  }

  return 'tool'
}

/**
 * Mask runs close only inside grace, local tools and finished runs always close.
 */
function useRunClose(run: ToolRunView): RunClose {
  const now = useNow(!isNil(run.graceNotBefore))
  const graceMs = graceDelayMs(run.graceNotBefore, now)

  const canCancel = canCancelRun({
    kind: cancelKindOf(run),
    provider: run.provider ?? 'openrouter',
    graceMs,
  })

  return {
    isRerunnable: isRerunnableRun(run),
    cancelLabel: closeLabelOf(run),
    canClose: isDismissableRun(run) || canCancel,
  }
}

/**
 * Placeholder row for a run that has not written its version yet.
 */
export function EditStripRunRow(props: EditStripRunRowProps) {
  const { run, fromNumber, isCurrent } = props
  const activity = useToolActivity({ toolKind: run.kind, recordId: run.recordId })
  const { detail, thumb } = rowViewOf({ run, fromNumber, activity })

  const handleOpen = () => {
    props.onOpen(run.id)
  }

  const handleRerun = () => {
    rerunRun(run, props.onRerun)
  }

  const handleClose = () => {
    closeRun({ run, onCancel: props.onCancel, onDismiss: props.onDismiss })
  }

  const { isRerunnable, cancelLabel, canClose } = useRunClose(run)
  const rerunLabel = rerunLabelOf(run)
  const friendlyError = runFriendlyError(run)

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
          <EditStripRunText run={run} fromNumber={fromNumber} detail={detail} />
          <EditStripRunSettings run={run} />
        </div>
      </button>

      {!isNil(friendlyError) && (
        <ErrorDetailsPopover error={friendlyError} className="h-7 rounded-control px-2 text-xxs" />
      )}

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

      {canClose && (
        <Button
          size="sm"
          variant="ghost"
          className="size-7 px-0 text-fg-2"
          aria-label={cancelLabel}
          onClick={handleClose}
        >
          <X size={14} aria-hidden />
        </Button>
      )}
    </li>
  )
}
