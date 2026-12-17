import { describe, expect, it } from 'vitest'

import { maskAreaBlock } from '@/features/image-generator/image-prompt-bar-rules'

const PLACEHOLDER = '<describe the change>'

describe('maskAreaBlock', () => {
  it('names the first area that still needs a description', () => {
    const prompt = [
      'Image 1 is the photo to edit. Image 2 marks the numbered areas.',
      `Area 1 (center, x 0–100%, y 0–100%): ${PLACEHOLDER}`,
      'Area 2 (right, x 72–100%, y 0–100%): blend in image 3 naturally.',
    ].join('\n')

    expect(maskAreaBlock({ prompt, transport: 'guide' })).toBe('Describe area 1')
  })

  it('passes once every area has text', () => {
    const prompt = 'Area 1 (center, x 0–100%, y 0–100%): add a hat'

    expect(maskAreaBlock({ prompt, transport: 'guide' })).toBeNull()
  })

  it('leaves native area lines out instead of blocking', () => {
    expect(maskAreaBlock({ prompt: PLACEHOLDER, transport: 'native-areas' })).toBeNull()
  })
})
