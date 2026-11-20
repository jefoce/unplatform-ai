import { MASK_UNDO_STEPS } from '../../constants'

export interface MaskUndoStack {
  push(mask: Uint8Array): void
  undo(): Uint8Array | null
  redo(): Uint8Array | null
  canUndo(): boolean
  canRedo(): boolean
}

interface MaskUndoState {
  past: Uint8Array[]
  future: Uint8Array[]
  current: Uint8Array | null
}

/**
 * Bounded snapshot history. Every stored and returned mask is a copy.
 */
export function createMaskUndoStack(initial?: Uint8Array): MaskUndoStack {
  let current: Uint8Array | null = null

  if (initial) {
    current = Uint8Array.from(initial)
  }

  const state: MaskUndoState = {
    past: [],
    future: [],
    current,
  }

  function rememberPast(mask: Uint8Array): void {
    state.past.push(mask)

    if (state.past.length > MASK_UNDO_STEPS) {
      state.past.shift()
    }
  }

  return {
    push(mask) {
      if (state.current) {
        rememberPast(state.current)
      }

      state.current = Uint8Array.from(mask)
      state.future = []
    },
    undo() {
      const previous = state.past.pop()

      if (!previous || !state.current) {
        return null
      }

      state.future.push(state.current)
      state.current = previous

      return Uint8Array.from(previous)
    },
    redo() {
      const next = state.future.pop()

      if (!next || !state.current) {
        return null
      }

      rememberPast(state.current)
      state.current = next

      return Uint8Array.from(next)
    },
    canUndo() {
      return state.past.length > 0
    },
    canRedo() {
      return state.future.length > 0
    },
  }
}
