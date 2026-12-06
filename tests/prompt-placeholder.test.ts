import { describe, expect, it } from 'vitest'

import {
  IMAGE_PROMPT_PLACEHOLDER,
  VIDEO_FRAMES_PROMPT_PLACEHOLDER,
  VIDEO_PROMPT_PLACEHOLDER,
} from '@/features/generator/prompt/PromptField'

// The video placeholder follows the active sub-mode. References teach mentions, Frames does not.
const REFERENCE_PLACEHOLDERS = [
  [
    'video references',
    VIDEO_PROMPT_PLACEHOLDER,
    'Describe your video: @Image 1, @Video 1, @Audio 1..',
  ],
  ['image', IMAGE_PROMPT_PLACEHOLDER, 'Describe your image: @Image 1, @Image 2..'],
] as const

describe('prompt placeholders', () => {
  it.each(REFERENCE_PLACEHOLDERS)(
    'shows the reference copy on the %s tab',
    (tab, placeholder, expected) => {
      expect(placeholder, tab).toBe(expected)
    },
  )

  it('keeps the frames placeholder free of mention hints', () => {
    expect(VIDEO_FRAMES_PROMPT_PLACEHOLDER).toBe('Describe your video..')
  })
})
