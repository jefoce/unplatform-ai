/**
 * One cleared draft. Undo and finalize close it, whichever comes first, and only once.
 */
export interface ClearedDraft {
  undo: () => void

  /** The Undo offer ended, so files kept only for it can go. */
  finalize: () => void
}

export const CLEAR_UNDO_MS = 5000
