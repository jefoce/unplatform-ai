'use client'

import { type ReactNode, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { Button } from '@/ui/Button'

import { ToolActivityPrimary } from './tool-activity-primary'
import { ToolCancelButton } from './tool-cancel-button'
import { ToolRunError } from './tool-run-error'
import {
  cancelToolRun,
  dismissToolRun,
  latestToolRunFor,
  type ToolRunView,
  useToolRunTick,
} from './tool-run-status'
import { type ToolRunTarget, useToolRunTarget } from './tool-run-target'

type ToolPrimaryDataAttr = 'data-upscale-run' | 'data-matting-run'

type PrimaryAttrs = Record<string, true>

interface ToolPanelFooterProps {
  primaryLabel: string
  isPrimaryDisabled: boolean
  isPrimaryLoading?: boolean
  isPrimaryHidden?: boolean
  shouldCloseOnSuccess?: boolean
  primaryDataAttr?: ToolPrimaryDataAttr
  cancelLabel?: string
  extra?: ReactNode
  optionsKey?: string
  onCancel: () => void
  onPrimary: () => void
}

function isRunVisible(run: ToolRunView): boolean {
  if (run.isInterrupted) {
    return true
  }

  if (run.isCancelled) {
    return false
  }

  if (run.isDone && !run.isFailed) {
    return false
  }

  return true
}

function shownRunOf(run: ToolRunView | null): ToolRunView | null {
  if (isNil(run)) {
    return null
  }

  if (!isRunVisible(run)) {
    return null
  }

  return run
}

function failedRunOf(run: ToolRunView | null): ToolRunView | null {
  const shown = shownRunOf(run)

  if (isNil(shown) || !shown.isFailed) {
    return null
  }

  return shown
}

function activeRunOf(run: ToolRunView | null): ToolRunView | null {
  const shown = shownRunOf(run)

  if (isNil(shown) || shown.isFailed) {
    return null
  }

  return shown
}

function useFooterRun(target: ToolRunTarget | null): ToolRunView | null {
  useToolRunTick()

  if (isNil(target)) {
    return null
  }

  return latestToolRunFor(target.recordId, target.itemId)
}

function primaryAttrsOf(dataAttr: ToolPrimaryDataAttr | undefined): PrimaryAttrs {
  const attrs: PrimaryAttrs = {}

  if (dataAttr === 'data-upscale-run') {
    attrs['data-upscale-run'] = true
  }

  if (dataAttr === 'data-matting-run') {
    attrs['data-matting-run'] = true
  }

  return attrs
}

function closeHandlerOf(shouldClose: boolean, target: ToolRunTarget | null): (() => void) | null {
  if (!shouldClose) {
    return null
  }

  if (isNil(target)) {
    return null
  }

  return target.onClose
}

function useDismissDoneRun(run: ToolRunView | null, closePanel: (() => void) | null): void {
  const didSeeActive = useRef(false)

  useEffect(() => {
    if (isNil(run)) {
      didSeeActive.current = false

      return
    }

    if (!run.isDone && !run.isFailed && !run.isCancelled) {
      didSeeActive.current = true

      return
    }

    if (!run.isDone || run.isFailed || run.isCancelled) {
      return
    }

    const didClose = didSeeActive.current

    didSeeActive.current = false
    dismissToolRun(run.id)

    if (didClose && !isNil(closePanel)) {
      closePanel()
    }
  }, [run, closePanel])
}

function useClearFailedOnOptionChange(run: ToolRunView | null, optionsKey: string): void {
  const previousOptionsKey = useRef(optionsKey)

  // Any option change clears a stale error so the primary starts fresh.
  useEffect(() => {
    if (!isNil(run) && previousOptionsKey.current !== optionsKey) {
      dismissToolRun(run.id)
    }

    previousOptionsKey.current = optionsKey
  }, [run, optionsKey])
}

/**
 * Cancel, optional extra action and primary row shared by every tool panel.
 * A running run replaces the row. A failed run shows its error above the row.
 */
export function ToolPanelFooter(props: ToolPanelFooterProps) {
  const {
    primaryLabel,
    isPrimaryDisabled,
    isPrimaryLoading = false,
    shouldCloseOnSuccess = true,
    optionsKey = '',
  } = props

  const target = useToolRunTarget()
  const run = useFooterRun(target)
  const closePanel = closeHandlerOf(shouldCloseOnSuccess, target)
  const failedRun = failedRunOf(run)
  const activeRun = activeRunOf(run)

  useDismissDoneRun(run, closePanel)
  useClearFailedOnOptionChange(failedRun, optionsKey)

  const handleDismiss = () => {
    if (!isNil(failedRun)) {
      dismissToolRun(failedRun.id)
    }
  }

  const handlePrimary = () => {
    handleDismiss()
    props.onPrimary()
  }

  const handleCancelRun = () => {
    if (!isNil(activeRun)) {
      cancelToolRun(activeRun.id)
    }
  }

  if (!isNil(activeRun)) {
    return <ToolActivityPrimary run={activeRun} onCancel={handleCancelRun} />
  }

  const primaryAttrs = primaryAttrsOf(props.primaryDataAttr)

  return (
    <div className="space-y-1.5 pt-1">
      {!isNil(failedRun) && (
        <ToolRunError run={failedRun} onRetry={handlePrimary} onClose={handleDismiss} />
      )}

      <div data-tool-panel-footer className="flex justify-end gap-2">
        <ToolCancelButton label={props.cancelLabel ?? 'Cancel'} onCancel={props.onCancel} />
        {props.extra}
        {props.isPrimaryHidden !== true && (
          <Button
            size="md"
            variant="primary"
            className="min-w-20"
            data-tool-primary
            disabled={isPrimaryDisabled}
            loading={isPrimaryLoading}
            onClick={handlePrimary}
            {...primaryAttrs}
          >
            {primaryLabel}
          </Button>
        )}
      </div>
    </div>
  )
}
