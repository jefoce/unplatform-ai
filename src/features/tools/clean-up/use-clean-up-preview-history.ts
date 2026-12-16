'use client'

import { useCallback } from 'react'

interface UseCleanUpPreviewHistoryParams {
  undo: () => void
  redo: () => void
  cancelPendingEdit: () => void
  onClearMask: () => void
}

interface CleanUpPreviewHistoryState {
  undo: () => void
  redo: () => void
}

/**
 * Undo and Redo step through preview results and drop a pending debounced edit.
 */
export function useCleanUpPreviewHistory(
  params: UseCleanUpPreviewHistoryParams,
): CleanUpPreviewHistoryState {
  const { undo, redo, cancelPendingEdit, onClearMask } = params

  const handleUndo = useCallback((): void => {
    cancelPendingEdit()
    undo()
    onClearMask()
  }, [cancelPendingEdit, onClearMask, undo])

  const handleRedo = useCallback((): void => {
    cancelPendingEdit()
    redo()
    onClearMask()
  }, [cancelPendingEdit, onClearMask, redo])

  return { undo: handleUndo, redo: handleRedo }
}
