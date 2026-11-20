import { describe, expect, it } from 'vitest'

import { MASK_UNDO_STEPS } from '@/core/constants'
import { createMaskUndoStack } from '@/core/tools/mask/undo-stack'

function maskOf(value: number): Uint8Array {
  return new Uint8Array(4).fill(value)
}

function read(mask: Uint8Array | null): number[] {
  return mask ? Array.from(mask) : []
}

describe('mask undo stack', () => {
  it('undoes and redoes pushed snapshots', () => {
    const stack = createMaskUndoStack()

    expect(stack.canUndo()).toBe(false)
    expect(stack.canRedo()).toBe(false)
    expect(stack.undo()).toBeNull()

    stack.push(maskOf(1))
    expect(stack.canUndo()).toBe(false)

    stack.push(maskOf(2))
    expect(stack.canUndo()).toBe(true)
    expect(read(stack.undo())).toEqual([1, 1, 1, 1])
    expect(stack.canRedo()).toBe(true)
    expect(read(stack.redo())).toEqual([2, 2, 2, 2])
    expect(stack.canRedo()).toBe(false)
  })

  it('keeps an initial snapshot as the first undo state', () => {
    const stack = createMaskUndoStack(maskOf(5))

    stack.push(maskOf(6))

    expect(read(stack.undo())).toEqual([5, 5, 5, 5])
    expect(read(stack.redo())).toEqual([6, 6, 6, 6])
  })

  it(`bounds the history at ${MASK_UNDO_STEPS} steps`, () => {
    const stack = createMaskUndoStack()

    for (let value = 0; value < MASK_UNDO_STEPS + 10; value += 1) {
      stack.push(maskOf(value % 255))
    }

    let undos = 0

    while (stack.canUndo()) {
      stack.undo()
      undos += 1
    }

    expect(undos).toBe(MASK_UNDO_STEPS)
  })

  it('drops the redo branch after a new push', () => {
    const stack = createMaskUndoStack()

    stack.push(maskOf(1))
    stack.push(maskOf(2))
    stack.undo()
    stack.push(maskOf(3))

    expect(stack.canRedo()).toBe(false)
    expect(stack.redo()).toBeNull()
    expect(read(stack.undo())).toEqual([1, 1, 1, 1])
  })

  it('stores and returns copies, never the caller array', () => {
    const first = maskOf(1)
    const stack = createMaskUndoStack()

    stack.push(first)
    first[0] = 99
    stack.push(maskOf(2))

    const undone = stack.undo()

    if (undone) {
      undone[0] = 77
    }

    expect(read(stack.redo())).toEqual([2, 2, 2, 2])
    expect(read(stack.undo())).toEqual([1, 1, 1, 1])
  })
})
