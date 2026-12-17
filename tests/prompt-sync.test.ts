import { describe, expect, it } from 'vitest'

import { shouldApplyPrompt } from '@/features/generator/prompt/prompt-convert'

describe('shouldApplyPrompt', () => {
  it('applies a new external prompt', () => {
    expect(shouldApplyPrompt({ serialized: 'old', prompt: 'new', applied: 'old' })).toBe(true)
  })

  it('skips a prompt that was applied before the user typed', () => {
    expect(
      shouldApplyPrompt({ serialized: 'typed', prompt: 'external', applied: 'external' }),
    ).toBe(false)
  })

  it('skips when the editor already shows the prompt', () => {
    expect(shouldApplyPrompt({ serialized: 'same', prompt: 'same', applied: null })).toBe(false)
  })
})
