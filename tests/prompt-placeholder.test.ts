import { describe, expect, it } from 'vitest'

import {
  IMAGE_PROMPT_PLACEHOLDER,
  VIDEO_PROMPT_PLACEHOLDER,
} from '@/features/generator/prompt/PromptField'

const PLACEHOLDERS = [
  ['video', VIDEO_PROMPT_PLACEHOLDER],
  ['image', IMAGE_PROMPT_PLACEHOLDER],
] as const

describe('prompt placeholders', () => {
  it.each(PLACEHOLDERS)('teaches the mentions on the %s tab', (tab, placeholder) => {
    expect(placeholder, tab).toContain('Image 1')
    expect(placeholder, tab).toContain('Video 1')
    expect(placeholder, tab).toContain('Audio 1')
  })

  it.each(PLACEHOLDERS)('stays short on the %s tab', (tab, placeholder) => {
    expect(placeholder.length, tab).toBeLessThanOrEqual(80)
  })
})
