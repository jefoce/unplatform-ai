// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MEDIA_DRAG_TYPE } from '@/core/media/drag-payload'
import { currentMediaDragPayload, setMediaDrag } from '@/lib/media-drag'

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
