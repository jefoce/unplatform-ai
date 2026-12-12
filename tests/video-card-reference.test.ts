import { describe, expect, it } from 'vitest'

import { videoCardActions } from '@/features/history/actions/video-card-actions'

import { item } from './helpers/history'

describe('videoCardActions Reference', () => {
  it('offers a Reference action on a completed video', () => {
    const actions = videoCardActions(item('record-1'))

    expect(
      actions.some((action) => {
        return action.key === 'reference'
      }),
    ).toBe(true)
  })
})
