'use client'

import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import type { CleanUpEngineId } from '@/core/tools/clean-up'

import { encodeMask } from '../mask/mask-encode'
import type { MaskEditorTarget } from '../mask/use-mask-target'
import type { ToolModelDownload } from '../use-tool-model-download'
import {
  canRedoPreview,
  canUndoPreview,
  CLEAN_UP_PREVIEW_DEBOUNCE_MS,
  type CleanUpPreviewResult,
  createTrailingDebounce,
  currentPreviewResult,
  type TrailingDebounce,
} from './clean-up-preview-state'
import { useCleanUpPreviewActions } from './use-clean-up-preview-actions'
import { type RunCleanUpPreviewParams, useCleanUpPreviewRun } from './use-clean-up-preview-run'
import { useCleanUpPreviewStack } from './use-clean-up-preview-stack'

interface UseCleanUpPreviewParams {
  target: MaskEditorTarget | null
  engine: CleanUpEngineId | null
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
  canUndo: boolean
  canRedo: boolean
  onEditEnd: (mask: Uint8Array) => void
  undo: () => void
  redo: () => void
  apply: () => Promise<void>
  cancel: () => void
}

interface EditHookLatest {
  width: number
  height: number
  onClearMask: () => void
}

interface ScheduleEditParams {
  mask: Uint8Array
  base: string | null
  width: number
  height: number
  debounce: TrailingDebounce
  run: (params: RunCleanUpPreviewParams) => Promise<void>
  onError: (cause: unknown) => void
}

function scheduleEdit(params: ScheduleEditParams): void {
  const { mask, base, width, height, debounce, run, onError } = params
  const snapshot = mask.slice()

  debounce.schedule(() => {
    void encodeMask({ mask: snapshot, width, height })
      .then((encoded) => {
        return run({ mask: encoded, base, replace: false })
      })
      .catch(onError)
  })
}

function useCancelDebounceOnUnmount(debounceRef: RefObject<TrailingDebounce>): void {
  useEffect(() => {
    const debounce = debounceRef.current

    return () => {
      debounce.cancel()
    }
  }, [debounceRef])
}

/**
 * Debounced local preview of every painted selection. Results stack
 * so Undo and Redo step through them, and Apply stores the visible one.
 */
export function useCleanUpPreview(params: UseCleanUpPreviewParams): CleanUpPreviewState {
  const { target, engine, width, height, onClearMask, download } = params
  const { stack, push, replace, undo, redo } = useCleanUpPreviewStack()
  const stackRef = useRef(stack)
  const debounceRef = useRef(createTrailingDebounce(CLEAN_UP_PREVIEW_DEBOUNCE_MS))
  const latestRef = useRef<EditHookLatest>({ width, height, onClearMask })

  useLayoutEffect(() => {
    stackRef.current = stack
    latestRef.current = { width, height, onClearMask }
  })

  useCancelDebounceOnUnmount(debounceRef)

  const current = currentPreviewResult(stack)

  const handleResult = useCallback(
    (result: CleanUpPreviewResult, isReplace: boolean): void => {
      if (isReplace) {
        replace(result)
      } else {
        push(result)
      }

      latestRef.current.onClearMask()
    },
    [push, replace],
  )

  const previewRun = useCleanUpPreviewRun({
    target,
    engine,
    current,
    download,
    onResult: handleResult,
  })

  const actions = useCleanUpPreviewActions({
    target,
    stackRef,
    onError: previewRun.showError,
  })

  const onEditEnd = useCallback(
    (mask: Uint8Array): void => {
      if (isNil(engine) || isNil(target)) {
        return
      }

      const latest = latestRef.current
      const visible = currentPreviewResult(stackRef.current)

      scheduleEdit({
        mask,
        base: visible?.workingToken ?? null,
        width: latest.width,
        height: latest.height,
        debounce: debounceRef.current,
        run: previewRun.run,
        onError: previewRun.showError,
      })
    },
    [engine, previewRun.run, previewRun.showError, target],
  )

  const handleUndo = useCallback((): void => {
    debounceRef.current.cancel()
    undo()
    latestRef.current.onClearMask()
  }, [undo])

  const handleRedo = useCallback((): void => {
    debounceRef.current.cancel()
    redo()
    latestRef.current.onClearMask()
  }, [redo])

  return {
    stageSrc: current?.url ?? null,
    current,
    hasResult: !isNil(current),
    isRunning: previewRun.isRunning,
    isApplying: actions.isApplying,
    error: previewRun.error,
    canUndo: canUndoPreview(stack),
    canRedo: canRedoPreview(stack),
    onEditEnd,
    undo: handleUndo,
    redo: handleRedo,
    apply: actions.apply,
    cancel: actions.cancel,
  }
}
