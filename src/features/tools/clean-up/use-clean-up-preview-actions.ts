'use client'

import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'
import { mutate } from 'swr'

import type { CleanUpEngineId } from '@/core/tools/clean-up'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { editStackKey } from '@/lib/api/swr-keys'
import { applyCleanUpPreview, cancelCleanUpPreview } from '@/lib/api/tools'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'

import { closeMaskEditor } from '../mask/mask-editor-store'
import type { MaskEditorTarget } from '../mask/use-mask-target'
import {
  type CleanUpPreviewResult,
  type CleanUpPreviewStack,
  currentPreviewResult,
} from './clean-up-preview-state'

interface UseCleanUpPreviewActionsParams {
  target: MaskEditorTarget | null
  engine: CleanUpEngineId | null
  stackRef: RefObject<CleanUpPreviewStack>
  onError: (cause: unknown) => void
}

export interface CleanUpPreviewActionsState {
  isApplying: boolean
  apply: () => Promise<void>
  cancel: () => void
}

function lastTokenOf(stack: CleanUpPreviewStack): string | null {
  return stack.results.at(-1)?.workingToken ?? null
}

/**
 * Stores the visible result as one version and drops the session
 * folder on Cancel.
 */
interface ApplyCurrentParams {
  current: CleanUpPreviewResult
  controller: AbortController
  targetRef: RefObject<MaskEditorTarget | null>
  engineRef: RefObject<CleanUpEngineId | null>
  onError: (cause: unknown) => void
}

async function applyCurrent(params: ApplyCurrentParams): Promise<void> {
  const { current, controller, targetRef, engineRef, onError } = params

  try {
    const { versionId } = await applyCleanUpPreview(
      { workingToken: current.workingToken, engine: engineRef.current ?? undefined },
      controller.signal,
    )

    if (controller.signal.aborted) {
      return
    }

    const recordId = targetRef.current?.recordId

    if (!isNil(recordId) && !isNil(versionId)) {
      await mutate(editStackKey(recordId))
      useHistoryVersionStore.getState().openVersion({ recordId, versionId })
    }

    await Promise.all([refreshHistoryFeeds(), refreshImages()])
    closeMaskEditor()
  } catch (cause) {
    if (!controller.signal.aborted) {
      onError(cause)
    }
  }
}

export function useCleanUpPreviewActions(
  params: UseCleanUpPreviewActionsParams,
): CleanUpPreviewActionsState {
  const { target, engine, stackRef, onError } = params
  const [isApplying, setIsApplying] = useState(false)
  const isApplyingRef = useRef(false)
  const applyControllerRef = useRef<AbortController | null>(null)
  const targetRef = useRef(target)
  const engineRef = useRef(engine)

  useLayoutEffect(() => {
    targetRef.current = target
    engineRef.current = engine
  })

  useEffect(() => {
    return () => {
      applyControllerRef.current?.abort()
    }
  }, [])

  const apply = useCallback(async (): Promise<void> => {
    const current = currentPreviewResult(stackRef.current)

    if (isNil(current) || isApplyingRef.current) {
      return
    }

    const controller = new AbortController()

    applyControllerRef.current = controller
    isApplyingRef.current = true
    setIsApplying(true)

    try {
      await applyCurrent({ current, controller, targetRef, engineRef, onError })
    } finally {
      if (applyControllerRef.current === controller) {
        applyControllerRef.current = null
      }

      isApplyingRef.current = false
      setIsApplying(false)
    }
  }, [onError, stackRef])

  const cancel = useCallback((): void => {
    applyControllerRef.current?.abort()

    const token = lastTokenOf(stackRef.current)

    if (!isNil(token)) {
      void cancelCleanUpPreview({ workingToken: token }).catch(onError)
    }
  }, [onError, stackRef])

  return { isApplying, apply, cancel }
}
