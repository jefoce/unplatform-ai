import { isNil } from 'lodash-es'

export const CLEAN_UP_PREVIEW_DEBOUNCE_MS = 300

export interface CleanUpPreviewResult {
  workingToken: string
  url: string
  width: number
  height: number
  base: string | null
  mask: string
}

export interface CleanUpPreviewStack {
  results: CleanUpPreviewResult[]
  index: number
}

export const EMPTY_CLEAN_UP_PREVIEW_STACK: CleanUpPreviewStack = { results: [], index: -1 }

/**
 * Result the stage shows, or null for the original image.
 */
export function currentPreviewResult(stack: CleanUpPreviewStack): CleanUpPreviewResult | null {
  return stack.results[stack.index] ?? null
}

/**
 * Appends a result after the visible one and drops the redo branch.
 */
export function pushPreviewResult(
  stack: CleanUpPreviewStack,
  result: CleanUpPreviewResult,
): CleanUpPreviewStack {
  const results = [...stack.results.slice(0, stack.index + 1), result]

  return { results, index: results.length - 1 }
}

/**
 * Swaps the visible result for an engine rerun and drops the redo branch.
 */
export function replacePreviewResult(
  stack: CleanUpPreviewStack,
  result: CleanUpPreviewResult,
): CleanUpPreviewStack {
  if (stack.index < 0) {
    return pushPreviewResult(stack, result)
  }

  const results = [...stack.results.slice(0, stack.index), result]

  return { results, index: results.length - 1 }
}

export function canUndoPreview(stack: CleanUpPreviewStack): boolean {
  return stack.index >= 0
}

export function canRedoPreview(stack: CleanUpPreviewStack): boolean {
  return stack.index < stack.results.length - 1
}

export function undoPreview(stack: CleanUpPreviewStack): CleanUpPreviewStack {
  return { ...stack, index: Math.max(-1, stack.index - 1) }
}

export function redoPreview(stack: CleanUpPreviewStack): CleanUpPreviewStack {
  return { ...stack, index: Math.min(stack.results.length - 1, stack.index + 1) }
}

export interface TrailingDebounce {
  schedule: (task: () => void) => void
  cancel: () => void
}

type DebounceTimer = ReturnType<typeof setTimeout>

/**
 * Runs the last scheduled task once the caller stays quiet for `delayMs`.
 */
export function createTrailingDebounce(delayMs: number): TrailingDebounce {
  let timer: DebounceTimer | null = null

  function clear(): void {
    if (!isNil(timer)) {
      clearTimeout(timer)
      timer = null
    }
  }

  return {
    schedule: (task) => {
      clear()

      timer = setTimeout(() => {
        timer = null
        task()
      }, delayMs)
    },
    cancel: clear,
  }
}
