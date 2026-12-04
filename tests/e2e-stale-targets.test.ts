import { describe, expect, it } from 'vitest'

import { stalePageTargetIds } from './e2e/lib/stale-targets.mjs'

function page(targetId: string, browserContextId?: string) {
  return { targetId, type: 'page', url: 'http://127.0.0.1:1/', browserContextId }
}

describe('stalePageTargetIds', () => {
  it('keeps the current page and closes the rest', () => {
    const targets = [page('app'), page('old-image', 'ctx-1'), page('old-video')]

    expect(stalePageTargetIds(targets, 'app')).toEqual(['old-image', 'old-video'])
  })

  it('ignores non-page targets', () => {
    const targets = [
      page('app'),
      { targetId: 'worker', type: 'service_worker', url: 'http://127.0.0.1:1/sw.js' },
    ]

    expect(stalePageTargetIds(targets, 'app')).toEqual([])
  })

  it('closes every page when no current target is known', () => {
    const targets = [page('old-image', 'ctx-1'), page('old-video')]

    expect(stalePageTargetIds(targets, null)).toEqual(['old-image', 'old-video'])
  })
})
