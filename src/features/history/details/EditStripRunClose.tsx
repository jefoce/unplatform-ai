'use client'

import { isNil } from 'lodash-es'
import { X } from 'lucide-react'

import { canCancelRun, graceDelayMs, type RunCancelKind } from '@/core/submit-state'
import { dismissToolRun } from '@/features/tools/tool-run-status'
import type { ToolRunView } from '@/features/tools/tool-run-types'
import { useNow } from '@/lib/use-now'
import { Button } from '@/ui/Button'

interface EditStripRunCloseProps {
  run: ToolRunView
  onCancel: (id: string) => void
  onDismiss?: (id: string) => void
}

function isDismissableRun(run: ToolRunView): boolean {
  return run.isInterrupted || run.isFailed || run.outcome === 'no-faces'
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

function cancelKindOf(run: ToolRunView): RunCancelKind {
  if (run.kind === 'mask') {
    return 'mask'
  }

  return 'tool'
}

function useCloseAllowed(run: ToolRunView): boolean {
  const now = useNow(!isNil(run.graceNotBefore))
  const graceMs = graceDelayMs(run.graceNotBefore, now)

  const canCancel = canCancelRun({
    kind: cancelKindOf(run),
    provider: run.provider ?? 'openrouter',
    graceMs,
  })

  return isDismissableRun(run) || canCancel
}

/**
 * Mask runs close only inside grace, local tools and finished runs always close.
 */
export function EditStripRunClose(props: EditStripRunCloseProps) {
  const canClose = useCloseAllowed(props.run)
  const cancelLabel = closeLabelOf(props.run)

  const handleClose = () => {
    closeRun({ run: props.run, onCancel: props.onCancel, onDismiss: props.onDismiss })
  }

  if (!canClose) {
    return null
  }

  return (
    <Button
      size="sm"
      variant="ghost"
      className="size-7 px-0 text-fg-2"
      aria-label={cancelLabel}
      onClick={handleClose}
    >
      <X size={14} aria-hidden />
    </Button>
  )
}
