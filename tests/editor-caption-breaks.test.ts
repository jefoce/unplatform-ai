import { describe, expect, it } from 'vitest'

import { buildCues } from '@/core/editor/captions'
import { cueText } from '@/core/editor/title-cues'

/** Captions of a sentence said at an even pace. */
function captionsOf(text: string, chars: number): string[] {
  const words = text.split(' ').map((word, index) => {
    return { text: word, frame: index * 9, endFrame: index * 9 + 8 }
  })

  return buildCues(words, { fps: 30, chars, fromFrame: 0 }).map(cueText)
}

describe('caption breaks', () => {
  it('fall after a comma when both sides stay well filled', () => {
    expect(
      captionsOf('When the light in the room is low, open the window a little further.', 48),
    ).toEqual(['When the light in the room is low,', 'open the window a little further.'])
  })

  it('share the words instead of leaving two at the end', () => {
    const captions = captionsOf(
      'Nobody expected that the small garden would grow so much fruit.',
      58,
    )

    expect(captions).toHaveLength(2)
    expect(captions[1]?.split(' ').length).toBeGreaterThan(3)
  })

  it('never lose or repeat a word', () => {
    const text =
      'a very long sentence without any comma that has to be cut into many small captions'

    expect(captionsOf(text, 20).join(' ')).toBe(text)
  })
})
