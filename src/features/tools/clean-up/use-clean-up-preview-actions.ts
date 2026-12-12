'use client'

import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'
import { mutate } from 'swr'

import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { editStackKey } from '@/lib/api/swr-keys'
import { applyCleanUpPreview, cancelCleanUpPreview } from '@/lib/api/tools'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'

import { closeMaskEditor } from '../mask/mask-editor-store'
import type { MaskEditorTarget } from '../mask/use-mask-target'
import { type CleanUpPreviewStack, currentPreviewResult } from './clean-up-preview-state'

interface UseCleanUpPreviewActionsParams {
  target: MaskEditorTarget | null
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
export function useCleanUpPreviewActions(
  params: UseCleanUpPreviewActionsParams,
): CleanUpPreviewActionsState {
  const { target, stackRef, onError } = params
  const [isApplying, setIsApplying] = useState(false)
  const isApplyingRef = useRef(false)
  const applyControllerRef = useRef<AbortController | null>(null)
  const targetRef = useRef(target)

  useLayoutEffect(() => {
    targetRef.current = target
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
      const { versionId } = await applyCleanUpPreview(
        { workingToken: current.workingToken },
        controller.signal,
      )

      const recordId = targetRef.current?.recordId

      if (controller.signal.aborted) {
        return
      }

      if (!isNil(recordId)) {
        await mutate(editStackKey(recordId))
        useHistoryVersionStore.getState().openVersion({ recordId, versionId })
        await Promise.all([refreshHistoryFeeds(), refreshImages()])
      }

      closeMaskEditor()
    } catch (cause) {
      if (!controller.signal.aborted) {
        onError(cause)
      }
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
