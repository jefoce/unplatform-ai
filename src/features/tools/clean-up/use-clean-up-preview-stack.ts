'use client'

import { useCallback, useState } from 'react'

import {
  type CleanUpPreviewResult,
  type CleanUpPreviewStack,
  EMPTY_CLEAN_UP_PREVIEW_STACK,
  pushPreviewResult,
  redoPreview,
  replacePreviewResult,
  undoPreview,
} from './clean-up-preview-state'

export interface CleanUpPreviewStackState {
  stack: CleanUpPreviewStack
  push: (result: CleanUpPreviewResult) => void
  replace: (result: CleanUpPreviewResult) => void
  undo: () => void
  redo: () => void
}

/**
 * Ordered preview results and the visible index.
 */
export function useCleanUpPreviewStack(): CleanUpPreviewStackState {
  const [stack, setStack] = useState<CleanUpPreviewStack>(EMPTY_CLEAN_UP_PREVIEW_STACK)

  const push = useCallback((result: CleanUpPreviewResult): void => {
    setStack((previous) => {
      return pushPreviewResult(previous, result)
    })
  }, [])

  const replace = useCallback((result: CleanUpPreviewResult): void => {
    setStack((previous) => {
      return replacePreviewResult(previous, result)
    })
  }, [])

  const undo = useCallback((): void => {
    setStack((previous) => {
      return undoPreview(previous)
    })
  }, [])

  const redo = useCallback((): void => {
    setStack((previous) => {
      return redoPreview(previous)
    })
  }, [])

  return { stack, push, replace, undo, redo }
}
