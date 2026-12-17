import { useCallback, useMemo, useState } from 'react'
import { isNil } from 'lodash-es'

import {
  createMaskUndoStack,
  diffMaskDelta,
  type MaskDelta,
  type MaskUndoStack,
} from '@/core/tools/mask/undo-stack'

export interface MaskHistorySize {
  width: number
  height: number
}

export interface MaskHistoryState {
  mask: Uint8Array | null
  revision: number
  redrawKey: number
  canUndo: boolean
  canRedo: boolean
  commit: (mask: Uint8Array) => void
  commitStroke: (delta: MaskDelta) => void
  load: (mask: Uint8Array) => void
  undo: () => void
  redo: () => void
}

interface LoadedMask extends MaskHistorySize {
  mask: Uint8Array
  revision: number
  redrawKey: number
}

interface NextLoadedParams {
  current: LoadedMask | null
  mask: Uint8Array
  width: number
  height: number
  isRedraw: boolean
}

interface HistoryFlags {
  canUndo: boolean
  canRedo: boolean
}

interface HistoryView {
  mask: Uint8Array
  revision: number
  redrawKey: number
  canUndo: boolean
  canRedo: boolean
}

interface ViewParams {
  loaded: LoadedMask | null
  fallback: Uint8Array
  flags: HistoryFlags
  width: number
  height: number
}

interface ActionParams extends MaskHistorySize {
  mask: Uint8Array
  stack: MaskUndoStack
  setLoaded: (update: (current: LoadedMask | null) => LoadedMask) => void
  syncFlags: () => void
}

const DEFAULT_FLAGS: HistoryFlags = { canUndo: false, canRedo: false }

function nextLoaded(params: NextLoadedParams): LoadedMask {
  const { current, mask, width, height, isRedraw } = params
  const revision = (current?.revision ?? 0) + 1
  const previousKey = current?.redrawKey ?? 0

  if (isRedraw) {
    return { mask, width, height, revision, redrawKey: previousKey + 1 }
  }

  return { mask, width, height, revision, redrawKey: previousKey }
}

function currentOf(params: ViewParams): LoadedMask | null {
  const { loaded, width, height } = params

  if (isNil(loaded) || loaded.width !== width || loaded.height !== height) {
    return null
  }

  return loaded
}

function viewOf(params: ViewParams): HistoryView {
  const current = currentOf(params)
  let canUndo = false
  let canRedo = false

  if (!isNil(current)) {
    canUndo = params.flags.canUndo
    canRedo = params.flags.canRedo
  }

  return {
    mask: current?.mask ?? params.fallback,
    revision: current?.revision ?? 0,
    redrawKey: current?.redrawKey ?? 0,
    canUndo,
    canRedo,
  }
}

function createActions(params: ActionParams) {
  const { mask, width, height, stack, setLoaded, syncFlags } = params

  const replace = (next: Uint8Array, isRedraw: boolean) => {
    setLoaded((previous) => {
      return nextLoaded({ current: previous, mask: next, width, height, isRedraw })
    })
  }

  const commit = (next: Uint8Array) => {
    const delta = diffMaskDelta({ before: mask, mask: next, width, height })

    if (!isNil(delta)) {
      stack.push(delta)
    }

    replace(next, true)
    syncFlags()
  }

  const commitStroke = (delta: MaskDelta) => {
    stack.push(delta)
    replace(mask, false)
    syncFlags()
  }

  const undo = () => {
    if (!stack.undo(mask, width)) {
      return
    }

    replace(mask, true)
    syncFlags()
  }

  const redo = () => {
    if (!stack.redo(mask, width)) {
      return
    }

    replace(mask, true)
    syncFlags()
  }

  return { commit, commitStroke, undo, redo }
}

/**
 * Holds the active mask buffer and its region undo history.
 * Strokes mutate the buffer in place and report one region delta each.
 */
export function useMaskHistory(size: MaskHistorySize): MaskHistoryState {
  const [loaded, setLoaded] = useState<LoadedMask | null>(null)
  const [flags, setFlags] = useState<HistoryFlags>(DEFAULT_FLAGS)

  const [stack, setStack] = useState<MaskUndoStack>(() => {
    return createMaskUndoStack()
  })

  const defaultMask = useMemo(() => {
    return new Uint8Array(size.width * size.height)
  }, [size.width, size.height])

  const view = viewOf({ loaded, fallback: defaultMask, flags, ...size })

  const syncFlags = useCallback(() => {
    setFlags({ canUndo: stack.canUndo(), canRedo: stack.canRedo() })
  }, [stack])

  const actions = createActions({ mask: view.mask, ...size, stack, setLoaded, syncFlags })

  const load = useCallback(
    (next: Uint8Array) => {
      setStack(createMaskUndoStack())

      setLoaded((previous) => {
        return nextLoaded({
          current: previous,
          mask: next,
          width: size.width,
          height: size.height,
          isRedraw: true,
        })
      })

      setFlags(DEFAULT_FLAGS)
    },
    [size.width, size.height],
  )

  return {
    mask: view.mask,
    revision: view.revision,
    redrawKey: view.redrawKey,
    canUndo: view.canUndo,
    canRedo: view.canRedo,
    ...actions,
    load,
  }
}
