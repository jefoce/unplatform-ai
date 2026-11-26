'use client'

import { type ReactNode, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { Button } from '@/ui/Button'

import { ToolCancelButton } from './tool-cancel-button'
import { ToolRunError } from './tool-run-error'
import { ToolRunProgress } from './tool-run-progress'
import {
  cancelToolRun,
  dismissToolRun,
  latestToolRunFor,
  retryToolRun,
  type ToolRunView,
  useToolRunTick,
} from './tool-run-status'
import { useToolRunTarget } from './tool-run-target'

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
  onCancel: () => void
  onPrimary: () => void
}

function isRunVisible(run: ToolRunView): boolean {
  if (run.isCancelled) {
    return false
  }

  if (run.isDone && !run.isFailed) {
    return false
  }

  return true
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

/**
 * Cancel, optional extra action and primary row shared by every tool panel.
 * While a run is tracked for this item, the row becomes its progress or error.
 */
export function ToolPanelFooter(props: ToolPanelFooterProps) {
  const {
    primaryLabel,
    isPrimaryDisabled,
    isPrimaryLoading = false,
    shouldCloseOnSuccess = true,
  } = props

  const target = useToolRunTarget()

  useToolRunTick()
  let run: ToolRunView | null = null
  let closePanel: (() => void) | null = null

  if (!isNil(target)) {
    run = latestToolRunFor(target.recordId, target.itemId)

    if (shouldCloseOnSuccess) {
      closePanel = target.onClose
    }
  }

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

    if (run.isDone && !run.isFailed && !run.isCancelled) {
      const didClose = didSeeActive.current

      didSeeActive.current = false
      dismissToolRun(run.id)

      if (didClose && !isNil(closePanel)) {
        closePanel()
      }
    }
  }, [run, closePanel])

  const handleCancelRun = () => {
    if (!isNil(run)) {
      cancelToolRun(run.id)
    }
  }

  const handleRetry = () => {
    if (!isNil(run)) {
      retryToolRun(run.id)
    }
  }

  if (!isNil(run) && isRunVisible(run)) {
    if (run.isFailed) {
      return <ToolRunError run={run} onRetry={handleRetry} onClose={props.onCancel} />
    }

    return <ToolRunProgress run={run} onCancel={handleCancelRun} />
  }

  const primaryAttrs = primaryAttrsOf(props.primaryDataAttr)

  return (
    <div data-tool-panel-footer className="flex justify-end gap-2 pt-1">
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
          onClick={props.onPrimary}
          {...primaryAttrs}
        >
          {primaryLabel}
        </Button>
      )}
    </div>
  )
}
