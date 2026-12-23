'use client'

import { useCallback, useLayoutEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import type { CleanUpEngineId } from '@/core/tools/clean-up'

import type { MaskEditorTarget } from '../mask/use-mask-target'
import type { ToolModelDownload } from '../use-tool-model-download'
import {
  canRedoPreview,
  canUndoPreview,
  type CleanUpPreviewResult,
  currentPreviewResult,
} from './clean-up-preview-state'
import { useCleanUpPreviewActions } from './use-clean-up-preview-actions'
import { useCleanUpPreviewHistory } from './use-clean-up-preview-history'
import { type MissingModelParams, useCleanUpPreviewRun } from './use-clean-up-preview-run'
import { useCleanUpPreviewStack } from './use-clean-up-preview-stack'
import { useCleanUpReplay } from './use-clean-up-replay'

interface UseCleanUpPreviewParams {
  target: MaskEditorTarget | null
  engine: CleanUpEngineId | null
  isModelInstalled: boolean
  width: number
  height: number
  onClearMask: () => void
  download: ToolModelDownload
}

export interface CleanUpPreviewState {
  stageSrc: string | null
  current: CleanUpPreviewResult | null
  hasResult: boolean
  isRunning: boolean
  isApplying: boolean
  error: string | null
  hint: string | null
  canUndo: boolean
  canRedo: boolean
  onEditEnd: (mask: Uint8Array) => void
  undo: () => void
  redo: () => void
  apply: () => Promise<void>
  cancel: () => void
  onDownloadCancel: () => void
}

/**
 * Debounced local preview of every painted selection. Results stack
 * so Undo and Redo step through them, and Apply stores the visible one.
 */
export function useCleanUpPreview(params: UseCleanUpPreviewParams): CleanUpPreviewState {
  const { target, engine, isModelInstalled, width, height, onClearMask, download } = params
  const { stack, push, replace, undo, redo } = useCleanUpPreviewStack()
  const stackRef = useRef(stack)
  const missingHandlerRef = useRef<((missing: MissingModelParams) => void) | null>(null)

  useLayoutEffect(() => {
    stackRef.current = stack
  })

  const current = currentPreviewResult(stack)

  const handleResult = useCallback(
    (result: CleanUpPreviewResult, isReplace: boolean): void => {
      if (isReplace) {
        replace(result)
      } else {
        push(result)
      }

      onClearMask()
    },
    [onClearMask, push, replace],
  )

  const handleMissingModel = useCallback((missing: MissingModelParams): void => {
    missingHandlerRef.current?.(missing)
  }, [])

  const previewRun = useCleanUpPreviewRun({
    target,
    engine,
    download,
    onResult: handleResult,
    onMissingModel: handleMissingModel,
  })

  const getBase = useCallback((): string | null => {
    return currentPreviewResult(stackRef.current)?.workingToken ?? null
  }, [])

  const { hint, onEditEnd, onDownloadCancel, onMissingModel, cancelPendingEdit } = useCleanUpReplay(
    {
      target,
      engine,
      isModelInstalled,
      current,
      width,
      height,
      download,
      run: previewRun.run,
      showError: previewRun.showError,
      getBase,
    },
  )

  useLayoutEffect(() => {
    missingHandlerRef.current = onMissingModel
  }, [onMissingModel])

  const actions = useCleanUpPreviewActions({
    target,
    engine,
    stackRef,
    onError: previewRun.showError,
  })

  const history = useCleanUpPreviewHistory({ undo, redo, cancelPendingEdit, onClearMask })

  return {
    stageSrc: current?.url ?? null,
    current,
    hasResult: !isNil(current),
    isRunning: previewRun.isRunning,
    isApplying: actions.isApplying,
    error: previewRun.error,
    hint,
    canUndo: canUndoPreview(stack),
    canRedo: canRedoPreview(stack),
    onEditEnd,
    undo: history.undo,
    redo: history.redo,
    apply: actions.apply,
    cancel: actions.cancel,
    onDownloadCancel,
  }
}
