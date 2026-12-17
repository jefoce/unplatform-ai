import { describe, expect, it } from 'vitest'

import { recordFriendlyError } from '@/core/provider-errors'

describe('recordFriendlyError', () => {
  it('resolves an image preset id', () => {
    const error = recordFriendlyError({
      kind: 'image',
      presetId: 'seedream-5-0-flash',
      provider: 'openrouter',
      raw: 'blocked by policy',
    })

    expect(error.raw).toBe('blocked by policy')
    expect(error.title.length).toBeGreaterThan(0)
  })

  it('uses the provider fallback for a missing video preset', () => {
    const error = recordFriendlyError({
      kind: 'video',
      presetId: 'missing',
      provider: 'custom',
      raw: 'Connection refused',
    })

    expect(error.raw).toBe('Connection refused')
    expect(error.kind).toBe('unknown')
  })
})
