// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'

import { DRAG_TRACE_KEY, traceDrag, useDragTraceStore } from '@/features/media-picker/drag-trace'

function transfer(types: string[]): DataTransfer {
  return { types } as unknown as DataTransfer
}

afterEach(() => {
  window.localStorage.removeItem(DRAG_TRACE_KEY)
  useDragTraceStore.getState().clear()
})

describe('drag trace', () => {
  it('records each event and its types when the flag is on', () => {
    window.localStorage.setItem(DRAG_TRACE_KEY, 'true')

    traceDrag('dragstart', transfer(['Files']))
    traceDrag('drop', transfer(['Files', 'text/plain']))

    expect(useDragTraceStore.getState().entries).toEqual([
      { id: 1, name: 'dragstart', types: ['Files'] },
      { id: 2, name: 'drop', types: ['Files', 'text/plain'] },
    ])
  })

  it('ignores events when the flag is off', () => {
    traceDrag('dragstart', transfer(['Files']))

    expect(useDragTraceStore.getState().entries).toEqual([])
  })
})
