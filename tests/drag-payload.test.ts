// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { currentMediaDragPayload, MEDIA_DRAG_TYPE, setMediaDrag } from '@/core/media/drag-payload'

function fakeTransfer(): DataTransfer {
  return { setData: vi.fn(), effectAllowed: 'none' } as unknown as DataTransfer
}

describe('currentMediaDragPayload', () => {
  afterEach(() => {
    document.dispatchEvent(new Event('dragend'))
  })

  it('remembers the payload set on dragstart', () => {
    const transfer = fakeTransfer()

    setMediaDrag(transfer, { kind: 'upload', uploadId: 'u1' })

    expect(transfer.setData).toHaveBeenCalledWith(
      MEDIA_DRAG_TYPE,
      JSON.stringify({ kind: 'upload', uploadId: 'u1' }),
    )

    expect(currentMediaDragPayload()).toEqual({ kind: 'upload', uploadId: 'u1' })
  })

  it('clears the payload on dragend', () => {
    setMediaDrag(fakeTransfer(), { kind: 'upload', uploadId: 'u1' })

    document.dispatchEvent(new Event('dragend'))

    expect(currentMediaDragPayload()).toBeNull()
  })
})
