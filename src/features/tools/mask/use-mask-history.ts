import { useCallback, useMemo, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { createMaskUndoStack } from '@/core/tools/mask/undo-stack'

export interface MaskHistorySize {
  width: number
  height: number
}

export interface MaskHistoryState {
  mask: Uint8Array | null
  canUndo: boolean
  canRedo: boolean
  commit: (mask: Uint8Array) => void
  load: (mask: Uint8Array) => void
  undo: () => void
  redo: () => void
}

interface LoadedMask {
  mask: Uint8Array
  width: number
  height: number
}

interface HistoryFlags {
  canUndo: boolean
  canRedo: boolean
}

export function useMaskHistory(size: MaskHistorySize | null): MaskHistoryState {
  const width = size?.width ?? 0
  const height = size?.height ?? 0

  const defaultMask = useMemo(() => {
    if (width <= 0 || height <= 0) {
      return null
    }

    return new Uint8Array(width * height).fill(255)
  }, [width, height])

  const [loaded, setLoaded] = useState<LoadedMask | null>(null)
  const [flags, setFlags] = useState<HistoryFlags>({ canUndo: false, canRedo: false })
  const stackRef = useRef(createMaskUndoStack())
  const stackSizeRef = useRef({ width: 0, height: 0 })

  const isLoaded = !isNil(loaded) && loaded.width === width && loaded.height === height
  const mask = isLoaded ? loaded.mask : defaultMask

  const syncFlags = () => {
    setFlags({ canUndo: stackRef.current.canUndo(), canRedo: stackRef.current.canRedo() })
  }

  const ensureStack = (current: Uint8Array | null): boolean => {
    if (isNil(current)) {
      return false
    }

    if (stackSizeRef.current.width !== width || stackSizeRef.current.height !== height) {
      stackRef.current = createMaskUndoStack(current)
      stackSizeRef.current = { width, height }
    }

    return true
  }

  const commit = (next: Uint8Array) => {
    if (!ensureStack(mask)) {
      return
    }

    stackRef.current.push(next)
    setLoaded({ mask: next, width, height })
    syncFlags()
  }

  const load = useCallback(
    (next: Uint8Array) => {
      stackRef.current = createMaskUndoStack(next)
      stackSizeRef.current = { width, height }
      setLoaded({ mask: next, width, height })
      setFlags({ canUndo: false, canRedo: false })
    },
    [height, width],
  )

  const undo = () => {
    if (!ensureStack(mask)) {
      return
    }

    const previous = stackRef.current.undo()

    if (!isNil(previous)) {
      setLoaded({ mask: previous, width, height })
    }

    syncFlags()
  }

  const redo = () => {
    if (!ensureStack(mask)) {
      return
    }

    const next = stackRef.current.redo()

    if (!isNil(next)) {
      setLoaded({ mask: next, width, height })
    }

    syncFlags()
  }

  return {
    mask,
    canUndo: isLoaded && flags.canUndo,
    canRedo: isLoaded && flags.canRedo,
    commit,
    load,
    undo,
    redo,
  }
}
