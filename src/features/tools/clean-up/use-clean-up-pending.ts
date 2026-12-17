'use client'

import { type RefObject, useCallback, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import type { CleanUpEngineId } from '@/core/tools/clean-up'
import { missingModelIdsOf } from '@/core/tools/tool-types'

import { encodeMask } from '../mask/mask-encode'
import type { MaskEditorTarget } from '../mask/use-mask-target'
import type { ToolModelDownload } from '../use-tool-model-download'
import {
  CLEAN_UP_PREVIEW_DEBOUNCE_MS,
  type CleanUpPreviewResult,
  createTrailingDebounce,
  type TrailingDebounce,
} from './clean-up-preview-state'
import type { MissingModelParams, RunCleanUpPreviewParams } from './use-clean-up-preview-run'

interface PendingStroke {
  mask: Uint8Array
  base: string | null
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

interface ConsumePendingParams {
  pendingStrokeRef: RefObject<PendingStroke | null>
  pendingRunRef: RefObject<RunCleanUpPreviewParams | null>
  debounceRef: RefObject<TrailingDebounce>
  width: number
  height: number
  run: (params: RunCleanUpPreviewParams) => Promise<void>
  showError: (cause: unknown) => void
}

interface ApplyEngineChangeParams {
  appliedEngineRef: RefObject<CleanUpEngineId | null>
  pendingRunRef: RefObject<RunCleanUpPreviewParams | null>
  current: CleanUpPreviewResult | null
  engine: CleanUpEngineId | null
  isModelInstalled: boolean
  run: (params: RunCleanUpPreviewParams) => Promise<void>
}

interface QueueEditParams {
  debounceRef: RefObject<TrailingDebounce>
  pendingStrokeRef: RefObject<PendingStroke | null>
  pendingRunRef: RefObject<RunCleanUpPreviewParams | null>
  mask: Uint8Array
  base: string | null
  width: number
  height: number
  isModelInstalled: boolean
  run: (params: RunCleanUpPreviewParams) => Promise<void>
  showError: (cause: unknown) => void
}

interface UseCleanUpPendingParams {
  target: MaskEditorTarget | null
  engine: CleanUpEngineId | null
  isModelInstalled: boolean
  current: CleanUpPreviewResult | null
  width: number
  height: number
  download: ToolModelDownload
  run: (params: RunCleanUpPreviewParams) => Promise<void>
  showError: (cause: unknown) => void
  getBase: () => string | null
}

export interface CleanUpPendingState {
  onEditEnd: (mask: Uint8Array) => void
  onMissingModel: (params: MissingModelParams) => void
  cancelPendingEdit: () => void
  hasPending: () => boolean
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

function consumePending(params: ConsumePendingParams): void {
  const { pendingStrokeRef, pendingRunRef, debounceRef, width, height, run, showError } = params
  const stroke = pendingStrokeRef.current

  if (!isNil(stroke)) {
    pendingStrokeRef.current = null
    pendingRunRef.current = null

    scheduleEdit({
      mask: stroke.mask,
      base: stroke.base,
      width,
      height,
      debounce: debounceRef.current,
      run,
      onError: showError,
    })

    return
  }

  const pending = pendingRunRef.current

  if (isNil(pending)) {
    return
  }

  pendingRunRef.current = null
  void run(pending)
}

function applyEngineChange(params: ApplyEngineChangeParams): void {
  const { appliedEngineRef, pendingRunRef, current, engine, isModelInstalled, run } = params

  if (isNil(engine)) {
    appliedEngineRef.current = null

    return
  }

  if (appliedEngineRef.current === engine) {
    return
  }

  appliedEngineRef.current = engine

  if (!isModelInstalled) {
    pendingRunRef.current = null

    if (!isNil(current)) {
      pendingRunRef.current = { mask: current.mask, base: current.base, replace: true }
    }

    return
  }

  pendingRunRef.current = null

  if (!isNil(current)) {
    void run({ mask: current.mask, base: current.base, replace: true })
  }
}

function queueEdit(params: QueueEditParams): void {
  const {
    debounceRef,
    pendingStrokeRef,
    pendingRunRef,
    mask,
    base,
    width,
    height,
    isModelInstalled,
    run,
    showError,
  } = params

  debounceRef.current.cancel()

  if (!isModelInstalled) {
    pendingStrokeRef.current = { mask: mask.slice(), base }
    pendingRunRef.current = null

    return
  }

  pendingStrokeRef.current = null
  pendingRunRef.current = null

  scheduleEdit({
    mask,
    base,
    width,
    height,
    debounce: debounceRef.current,
    run,
    onError: showError,
  })
}

/**
 * Owns the debounced preview run and the pending stroke kept while the model
 * is missing, replaying it once the model becomes installed.
 */
export function useCleanUpPending(params: UseCleanUpPendingParams): CleanUpPendingState {
  const {
    target,
    engine,
    isModelInstalled,
    current,
    width,
    height,
    download,
    run,
    showError,
    getBase,
  } = params

  const debounceRef = useRef(createTrailingDebounce(CLEAN_UP_PREVIEW_DEBOUNCE_MS))
  const pendingStrokeRef = useRef<PendingStroke | null>(null)
  const pendingRunRef = useRef<RunCleanUpPreviewParams | null>(null)
  const appliedEngineRef = useRef<CleanUpEngineId | null>(engine)
  const prevInstalledRef = useRef(isModelInstalled)

  useCancelDebounceOnUnmount(debounceRef)

  const replayPending = useCallback((): void => {
    consumePending({ pendingStrokeRef, pendingRunRef, debounceRef, width, height, run, showError })
  }, [height, run, showError, width])

  useEffect(() => {
    applyEngineChange({ appliedEngineRef, pendingRunRef, current, engine, isModelInstalled, run })
  }, [current, engine, isModelInstalled, run])

  useEffect(() => {
    const isInstalledBefore = prevInstalledRef.current

    prevInstalledRef.current = isModelInstalled

    if (isModelInstalled && !isInstalledBefore) {
      replayPending()
    }
  }, [isModelInstalled, replayPending])

  const onEditEnd = useCallback(
    (mask: Uint8Array): void => {
      if (isNil(engine) || isNil(target)) {
        return
      }

      queueEdit({
        debounceRef,
        pendingStrokeRef,
        pendingRunRef,
        mask,
        base: getBase(),
        width,
        height,
        isModelInstalled,
        run,
        showError,
      })
    },
    [engine, getBase, height, isModelInstalled, run, showError, target, width],
  )

  const onMissingModel = useCallback(
    (missing: MissingModelParams): void => {
      pendingStrokeRef.current = null
      pendingRunRef.current = missing.request
      download.openFor(missingModelIdsOf(missing.body), replayPending)
    },
    [download, replayPending],
  )

  const cancelPendingEdit = useCallback((): void => {
    debounceRef.current.cancel()
    pendingStrokeRef.current = null
    pendingRunRef.current = null
  }, [])

  const hasPending = useCallback((): boolean => {
    return !isNil(pendingStrokeRef.current) || !isNil(pendingRunRef.current)
  }, [])

  return { onEditEnd, onMissingModel, cancelPendingEdit, hasPending }
}
