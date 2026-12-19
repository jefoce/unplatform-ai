'use client'

import { type ReactNode, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { isRunActive } from '@/core/tools/tool-types'
import { GenerateActionLabel } from '@/features/shared/GenerateActionLabel'
import { GeneratePriceBlock } from '@/features/shared/GeneratePriceBlock'
import { InlineErrorSlot } from '@/features/shared/InlineErrorSlot'
import { Button } from '@/ui/Button'

import { clearToolActivity } from './tool-activity-store'
import { ToolCancelButton } from './tool-cancel-button'
import { useToolFooterState } from './tool-footer-state'
import { dismissToolRun } from './tool-run-status'
import { type ToolRunTarget, useToolRunTarget } from './tool-run-target'
import type { ToolRunView } from './tool-run-types'

type ToolPrimaryDataAttr = 'data-upscale-run' | 'data-matting-run'

type PrimaryAttrs = Record<string, true>

interface ToolPanelFooterProps {
  primaryLabel: string
  isPrimaryDisabled: boolean
  priceUsd: number | null
  isPrimaryHidden?: boolean
  shouldCloseOnSuccess?: boolean
  primaryDataAttr?: ToolPrimaryDataAttr
  cancelLabel?: string
  extra?: ReactNode
  optionsKey?: string
  onCancel: () => void
  onPrimary: () => void
}

interface ClearFailedParams {
  run: ToolRunView | null
  isFailed: boolean
  optionsKey: string
  target: ToolRunTarget | null
}

interface CancelLabelParams {
  isFailed: boolean
  label: string | undefined
}

interface FooterActionsParams {
  run: ToolRunView | null
  target: ToolRunTarget | null
  isFailed: boolean
  onCancel: () => void
  onPrimary: () => void
}

interface FooterActions {
  handleCancel: () => void
  handlePrimary: () => void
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

function clearFailure(target: ToolRunTarget | null): void {
  if (isNil(target)) {
    return
  }

  clearToolActivity({ toolKind: target.toolKind, recordId: target.recordId })
}

function dismissRun(run: ToolRunView | null, target: ToolRunTarget | null): void {
  if (!isNil(run)) {
    dismissToolRun(run.id)
  }

  clearFailure(target)
}

function useDismissDoneRun(run: ToolRunView | null, closePanel: (() => void) | null): void {
  const didSeeActive = useRef(false)

  useEffect(() => {
    if (isNil(run)) {
      didSeeActive.current = false

      return
    }

    if (isRunActive(run.status)) {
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

function useClearFailedOnOptionChange(params: ClearFailedParams): void {
  const { run, isFailed, optionsKey, target } = params
  const previousOptionsKey = useRef(optionsKey)

  // Any option change clears a stale error so the primary starts fresh.
  useEffect(() => {
    if (isFailed && !isNil(run) && previousOptionsKey.current !== optionsKey) {
      dismissRun(run, target)
    }

    previousOptionsKey.current = optionsKey
  }, [run, isFailed, optionsKey, target])
}

function cancelLabelOf(params: CancelLabelParams): string {
  const { isFailed, label } = params

  if (isFailed) {
    return 'Cancel'
  }

  return label ?? 'Cancel'
}

function useFooterActions(params: FooterActionsParams): FooterActions {
  const { run, target, isFailed, onCancel, onPrimary } = params

  const handleCancel = () => {
    if (isFailed) {
      dismissRun(run, target)
    }

    onCancel()
  }

  const handlePrimary = () => {
    if (isFailed) {
      dismissRun(run, target)
    }

    onPrimary()
  }

  return { handleCancel, handlePrimary }
}

/**
 * Cancel, optional extra action and primary row shared by every tool panel.
 * A running run replaces the row. A failed run shows its error above the row.
 */
export function ToolPanelFooter(props: ToolPanelFooterProps) {
  const {
    primaryLabel,
    isPrimaryDisabled,
    priceUsd,
    shouldCloseOnSuccess = true,
    optionsKey = '',
  } = props

  const target = useToolRunTarget()

  const state = useToolFooterState({
    toolKind: target?.toolKind ?? null,
    recordId: target?.recordId ?? null,
    label: primaryLabel,
  })

  const closePanel = closeHandlerOf(shouldCloseOnSuccess, target)
  const run = state.run

  const actions = useFooterActions({
    run,
    target,
    isFailed: state.isFailed,
    onCancel: props.onCancel,
    onPrimary: props.onPrimary,
  })

  useDismissDoneRun(run, closePanel)

  useClearFailedOnOptionChange({ run, isFailed: state.isFailed, optionsKey, target })

  const primaryAttrs = primaryAttrsOf(props.primaryDataAttr)
  const cancelLabel = cancelLabelOf({ isFailed: state.isFailed, label: props.cancelLabel })

  return (
    <div className="pt-1">
      {!isNil(state.message) && (
        <div className="flex justify-end pb-1">
          <InlineErrorSlot message={state.message} className="ml-auto flex-none" />
        </div>
      )}
      <div data-tool-panel-footer className="flex items-center gap-2">
        <ToolCancelButton label={cancelLabel} onCancel={actions.handleCancel} />
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {props.extra}
          {props.isPrimaryHidden !== true && (
            <Button
              size="md"
              variant="primary"
              className="min-w-20"
              data-tool-primary
              disabled={isPrimaryDisabled}
              onClick={actions.handlePrimary}
              {...primaryAttrs}
            >
              <GenerateActionLabel isCompact={false} />
              {!isNil(priceUsd) && (
                <GeneratePriceBlock price={priceUsd} listPrice={null} isCompact={false} />
              )}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
