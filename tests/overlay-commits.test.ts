import { describe, expect, it } from 'vitest'

import { bumpOverlayCommits } from '../src/features/player/overlay-commits'

describe('bumpOverlayCommits', () => {
  it('counts one commit on a stats holder', () => {
    const stats = { commits: 2 }

    bumpOverlayCommits(stats)

    expect(stats.commits).toBe(3)
  })

  it('does nothing without a holder outside an e2e build', () => {
    expect(() => {
      bumpOverlayCommits(null)
    }).not.toThrow()
  })
})
