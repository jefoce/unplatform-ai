import { describe, expect, it } from 'vitest'

import {
  createMaskRecorder,
  createMaskUndoStack,
  diffMaskDelta,
} from '@/core/tools/mask/undo-stack'

function filledMask(length: number, value: number): Uint8Array {
  return new Uint8Array(length).fill(value)
}

describe('mask region recorder', () => {
  it('captures the pixels a stroke is about to change', () => {
    const mask = new Uint8Array(16)
    const recorder = createMaskRecorder({ mask, width: 4, height: 4 })

    recorder.capture({ x: 1, y: 1, width: 2, height: 2 })
    mask[5] = 9
    mask[6] = 9
    mask[9] = 9
    mask[10] = 9

    const delta = recorder.delta()

    expect(delta?.rect).toEqual({ x: 1, y: 1, width: 2, height: 2 })
    expect(Array.from(delta?.before ?? [])).toEqual([0, 0, 0, 0])
  })

  it('keeps pre-stroke bytes when the box grows', () => {
    const mask = filledMask(36, 1)
    const recorder = createMaskRecorder({ mask, width: 6, height: 6 })

    recorder.capture({ x: 1, y: 1, width: 2, height: 2 })
    mask[7] = 50
    mask[8] = 50
    mask[13] = 50
    mask[14] = 50

    recorder.capture({ x: 1, y: 1, width: 4, height: 2 })
    mask[9] = 90
    mask[10] = 90

    const delta = recorder.delta()

    expect(delta?.rect).toEqual({ x: 1, y: 1, width: 4, height: 2 })
    expect(Array.from(delta?.before ?? [])).toEqual([1, 1, 1, 1, 1, 1, 1, 1])
  })

  it('ignores a box outside the mask', () => {
    const mask = new Uint8Array(16)
    const recorder = createMaskRecorder({ mask, width: 4, height: 4 })

    recorder.capture({ x: 10, y: 10, width: 2, height: 2 })

    expect(recorder.delta()).toBeNull()
  })
})

describe('mask undo stack', () => {
  it('restores a region and reapplies it', () => {
    const mask = new Uint8Array(16)
    const recorder = createMaskRecorder({ mask, width: 4, height: 4 })

    recorder.capture({ x: 1, y: 1, width: 2, height: 2 })
    mask[5] = 9
    mask[6] = 9
    mask[9] = 9
    mask[10] = 9

    const stack = createMaskUndoStack()
    const delta = recorder.delta()

    if (delta) {
      stack.push(delta)
    }

    expect(stack.undo(mask, 4)).toBe(true)
    expect(Array.from(mask)).toEqual(new Array<number>(16).fill(0))
    expect(stack.canUndo()).toBe(false)
    expect(stack.canRedo()).toBe(true)

    expect(stack.redo(mask, 4)).toBe(true)
    expect(mask[5]).toBe(9)
    expect(stack.redo(mask, 4)).toBe(false)
  })

  it('drops the redo branch after a new stroke', () => {
    const mask = filledMask(16, 1)
    const stack = createMaskUndoStack()

    stack.push({ rect: { x: 0, y: 0, width: 4, height: 4 }, before: filledMask(16, 0) })
    expect(stack.undo(mask, 4)).toBe(true)
    expect(stack.canRedo()).toBe(true)

    stack.push({ rect: { x: 0, y: 0, width: 1, height: 1 }, before: new Uint8Array(1) })

    expect(stack.canRedo()).toBe(false)
  })

  it('keeps fifty steps', () => {
    const mask = new Uint8Array(16)
    const stack = createMaskUndoStack()

    for (let index = 0; index < 60; index += 1) {
      stack.push({ rect: { x: 0, y: 0, width: 1, height: 1 }, before: new Uint8Array([index]) })
    }

    let undone = 0

    while (stack.undo(mask, 4)) {
      undone += 1
    }

    expect(undone).toBe(50)
  })
})

describe('mask diff', () => {
  it('bounds the changed pixels', () => {
    const before = new Uint8Array(25)
    const mask = new Uint8Array(25)

    mask[6] = 5
    mask[18] = 7

    const delta = diffMaskDelta({ before, mask, width: 5, height: 5 })

    expect(delta?.rect).toEqual({ x: 1, y: 1, width: 3, height: 3 })
    expect(Array.from(delta?.before ?? [])).toEqual(new Array<number>(9).fill(0))
  })

  it('returns null when nothing changed', () => {
    const mask = filledMask(9, 3)

    expect(diffMaskDelta({ before: mask, mask, width: 3, height: 3 })).toBeNull()
  })
})
