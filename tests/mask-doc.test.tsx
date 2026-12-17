// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { isSameDoc, type MaskDocSnapshot, snapshotDoc } from '@/features/tools/mask/mask-doc'
import { useMaskHistory } from '@/features/tools/mask/use-mask-history'

afterEach(cleanup)

const SIZE = { width: 4, height: 4 }

function docWith(pixels: Array<[number, number]>): MaskDocSnapshot {
  const mask = new Uint8Array(SIZE.width * SIZE.height)

  for (const [index, value] of pixels) {
    mask[index] = value
  }

  return snapshotDoc({
    areas: [
      {
        id: 'area-one',
        shape: 'brush',
        rect: null,
        refId: null,
        refVersionId: null,
        prompt: '',
        mask,
      },
    ],
    masks: [mask],
    activeMask: mask,
    activeId: 'area-one',
    refs: [],
  })
}

function maskOf(doc: MaskDocSnapshot): Uint8Array {
  return doc.areas[0]?.mask ?? new Uint8Array(16)
}

describe('mask doc guard', () => {
  it('restores the snapshot and clears undo after a discard', () => {
    const snapshot = docWith([[5, 255]])

    const { result } = renderHook(() => {
      return useMaskHistory(SIZE)
    })

    act(() => {
      result.current.load(maskOf(snapshot))
    })

    act(() => {
      result.current.commit(maskOf(docWith([[9, 255]])))
    })

    expect(result.current.canUndo).toBe(true)
    expect(isSameDoc(snapshot, docWith([[9, 255]]))).toBe(false)

    act(() => {
      result.current.load(maskOf(snapshot))
    })

    expect(result.current.canUndo).toBe(false)
    expect(result.current.mask).toEqual(maskOf(snapshot))
  })

  it('compares the painted pixels', () => {
    const first = docWith([[3, 120]])
    const second = docWith([[3, 120]])
    const changed = docWith([[3, 200]])

    expect(isSameDoc(first, second)).toBe(true)
    expect(isSameDoc(first, changed)).toBe(false)
  })

  it('counts a prompt change as a draft edit', () => {
    const first = docWith([[3, 120]])

    const changed: MaskDocSnapshot = {
      ...first,
      areas: first.areas.map((area) => {
        return { ...area, prompt: 'make it blue' }
      }),
    }

    expect(isSameDoc(first, changed)).toBe(false)
  })

  it('counts a reference change as a draft edit', () => {
    const first = docWith([[3, 120]])

    expect(isSameDoc(first, { ...first, refs: ['upload-one'] })).toBe(false)
  })

  it('counts a rect change as a draft edit', () => {
    const first = docWith([[3, 120]])

    const changed: MaskDocSnapshot = {
      ...first,
      areas: first.areas.map((area) => {
        return { ...area, rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 } }
      }),
    }

    expect(isSameDoc(first, changed)).toBe(false)
  })
})
