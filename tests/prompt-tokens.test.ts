import { describe, expect, it } from 'vitest'

import type { MediaKind } from '../src/core/media/media-types'
import { getPreset, VIDEO_PRESETS } from '../src/core/presets'
import { IMAGE_PRESETS } from '../src/core/presets/image'
import {
  canonicalizePrompt,
  idForSlot,
  missingSlots,
  normalizeMentionText,
  parsePromptParts,
  type PromptPart,
  promptSlots,
  referenceSlots,
  renderPromptForApi,
  serializeParts,
  slotLabel,
  slotToken,
} from '../src/core/prompt-tokens'
import type { Dict } from '../src/core/utility-types'

const counts = (image = 0, video = 0, audio = 0): Record<MediaKind, number> => {
  return {
    image,
    video,
    audio,
    unknown: 0,
  }
}

const text = (value: string): PromptPart => {
  return { type: 'text', text: value }
}

const slot = (kind: MediaKind, n: number): PromptPart => {
  return { type: 'slot', slot: { kind, n } }
}

describe('slot labels', () => {
  it('formats labels and stored tokens', () => {
    expect(slotLabel({ kind: 'image', n: 2 })).toBe('Image 2')
    expect(slotToken({ kind: 'video', n: 1 })).toBe('@Video 1')
  })
})

describe('parsePromptParts', () => {
  it('parses canonical tokens and round trips', () => {
    const prompt = 'The man from @Image 1 holds @Image 2 in @Video 1.'
    const parts = parsePromptParts(prompt, counts(2, 1))

    expect(parts).toEqual([
      text('The man from '),
      slot('image', 1),
      text(' holds '),
      slot('image', 2),
      text(' in '),
      slot('video', 1),
      text('.'),
    ])

    expect(serializeParts(parts)).toBe(prompt)
  })

  it('keeps line breaks in text parts', () => {
    expect(parsePromptParts('A\n@Image 1\nB', counts(1))).toEqual([
      text('A\n'),
      slot('image', 1),
      text('\nB'),
    ])
  })

  it('parses loose at and bracket forms even when missing', () => {
    expect(parsePromptParts('@image1', counts())).toEqual([slot('image', 1)])
    expect(parsePromptParts('@Img 2', counts())).toEqual([slot('image', 2)])
    expect(parsePromptParts('[Image 1]', counts())).toEqual([slot('image', 1)])
    expect(parsePromptParts('[image 1]', counts())).toEqual([slot('image', 1)])
  })

  it('parses a bare label only when the slot is attached', () => {
    expect(parsePromptParts('Image 1.', counts(1))).toEqual([slot('image', 1), text('.')])
    expect(parsePromptParts('Image 1.', counts())).toEqual([text('Image 1.')])
    expect(parsePromptParts('image 1', counts(1))).toEqual([text('image 1')])
  })

  it('never splits a longer number', () => {
    expect(parsePromptParts('Image 12', counts(2))).toEqual([text('Image 12')])
    expect(parsePromptParts('Image 12', counts(12))).toEqual([slot('image', 12)])
  })

  it('leaves legacy id tokens as text', () => {
    expect(parsePromptParts('Look at @[ref:a]', counts(1))).toEqual([text('Look at @[ref:a]')])
  })

  it('parses copied markdown mentions as slots', () => {
    expect(parsePromptParts('@[Image 1](image_1) holds @[Video 2](video_2)', counts(1, 1))).toEqual(
      [slot('image', 1), text(' holds '), slot('video', 2)],
    )
  })
})

describe('normalizeMentionText', () => {
  it('turns copied markdown mentions into canonical text', () => {
    expect(normalizeMentionText('@[Image 1](image_1) a cat')).toBe('@Image 1 a cat')
  })

  it('round trips a pasted video prompt through parse and serialize', () => {
    const parts = parsePromptParts('@[Image 1](image_1) a cat', counts(1))

    expect(serializeParts(parts)).toBe('@Image 1 a cat')
  })
})

describe('promptSlots', () => {
  it('returns unique canonical slots only', () => {
    expect(promptSlots('@Image 1 and @Image 1 and @Video 2 and Image 3')).toEqual([
      { kind: 'image', n: 1 },
      { kind: 'video', n: 2 },
    ])
  })
})

describe('missingSlots', () => {
  it('counts per kind and dedupes', () => {
    const prompt = '@Image 1 @Image 2 @Image 5 @Image 5 @Video 2'

    expect(missingSlots(prompt, counts(2, 0))).toEqual([
      { kind: 'image', n: 5 },
      { kind: 'video', n: 2 },
    ])

    expect(missingSlots(prompt, counts(2, 2))).toEqual([{ kind: 'image', n: 5 }])
  })
})

describe('renderPromptForApi', () => {
  it('renders Wan labels without the at prefix', () => {
    expect(renderPromptForApi('The @Image 1 meets @Video 2', getPreset('wan-3.0'))).toBe(
      'The Image 1 meets Video 2',
    )
  })

  it('renders Seedance 2.5 labels with the at prefix', () => {
    expect(renderPromptForApi('The @Image 1 meets @Video 2', getPreset('seedance-2.5'))).toBe(
      'The @Image 1 meets @Video 2',
    )
  })

  it('keeps text without canonical tokens unchanged', () => {
    const prompt = 'A plain prompt\t\twith  spaces'

    expect(renderPromptForApi(prompt, getPreset('wan-3.0'))).toBe(prompt)
  })

  it('renders angle bracket templates with kind and number tokens', () => {
    const preset = { ...getPreset('wan-3.0'), refLabel: '<{kind}_{n}>' }

    expect(renderPromptForApi('@Image 1 and @Video 2', preset)).toBe('<image_1> and <video_2>')
  })

  it('renders capitalized kind and zero-based index tokens', () => {
    const preset = { ...getPreset('wan-3.0'), refLabel: '{Kind} #{i}' }

    expect(renderPromptForApi('@Image 1', preset)).toBe('Image #0')
  })

  it('renders per-kind labels when the preset has them', () => {
    const preset = {
      ...getPreset('wan-3.0'),
      refLabels: {
        image: '<Picture {n}>',
        video: '<Video {n}>',
        audio: '<Audio {n}>',
      },
    }

    expect(renderPromptForApi('@Image 1, @Video 1 and @Audio 1', preset)).toBe(
      '<Picture 1>, <Video 1> and <Audio 1>',
    )
  })

  it('falls back to the shared label for a kind without its own', () => {
    const preset = {
      ...getPreset('wan-3.0'),
      refLabel: '<{kind}_{n}>',
      refLabels: { image: '<Picture {n}>' },
    }

    expect(renderPromptForApi('@Image 1, @Video 1 and @Audio 1', preset)).toBe(
      '<Picture 1>, <video_1> and <audio_1>',
    )
  })
})

describe('static preset reference labels', () => {
  it('keeps every video refLabel unchanged', () => {
    expect(
      VIDEO_PRESETS.map((preset) => {
        return [preset.id, preset.refLabel]
      }),
    ).toEqual([
      ['wan-3.0', '{Kind} {n}'],
      ['wan-3.0-prime', '{Kind} {n}'],
      ['happywan', '{Kind} {n}'],
      ['seedance-2.0', '{Kind} {n}'],
      ['seedance-2.0-mini', '@{Kind} {n}'],
      ['seedance-2.5', '@{Kind} {n}'],
      ['seedance-2.5-flash', '@{Kind} {n}'],
      ['seedance-2.6', '@{Kind} {n}'],
      ['flux-3-1-video', '{Kind} {n}'],
      ['gemini-omni-1.2-flash', '{Kind} {n}'],
      ['minimax-h3', '{Kind} {n}'],
      ['minimax-h3-max', '{Kind} {n}'],
      ['muse-video-2', '{Kind} {n}'],
    ])
  })

  it('keeps every image refLabel unchanged', () => {
    const labels = IMAGE_PRESETS.map((preset) => {
      return [preset.id, preset.refLabel]
    })

    expect(labels).toEqual([
      ['gemini-nano-banana-3', 'image {n}'],
      ['gemini-nano-banana-2.1', 'image {n}'],
      ['gemini-3.1-flash-lite-image', 'image {n}'],
      ['gemini-3.1-flash-image', 'image {n}'],
      ['gemini-3-pro-image', 'image {n}'],
      ['gemini-2.5-flash-image', 'image {n}'],
      ['minimax-h3-image', 'image {n}'],
      ['seedream-5-5', 'image {n}'],
      ['seedream-5-0-flash', 'image {n}'],
      ['seedream-5-0-lite', 'image {n}'],
      ['seedream-5-0-pro', 'image {n}'],
      ['gpt-image-2.6-sunburst', 'image {n}'],
      ['gpt-image-2.6-flare', 'image {n}'],
      ['gpt-image-2.5-sunburst', 'image {n}'],
      ['gpt-image-2.5-flare', 'image {n}'],
      ['gpt-image-2', 'image {n}'],
      ['flux-3-1-image', 'image {n}'],
      ['flux-3-image-klein', 'image {n}'],
      ['muse-image-2', 'image {n}'],
    ])
  })

  it('keeps one rendered sample prompt per family unchanged', () => {
    expect(renderPromptForApi('@Image 1 and @Video 2', getPreset('wan-3.0'))).toBe(
      'Image 1 and Video 2',
    )

    expect(renderPromptForApi('@Image 1', IMAGE_PRESETS[0])).toBe('image 1')
  })
})

describe('canonicalizePrompt', () => {
  it('converts loose forms to canonical tokens', () => {
    expect(canonicalizePrompt('@image1 and [Video 2] and @[ref:a]', counts(1))).toBe(
      '@Image 1 and @Video 2 and @[ref:a]',
    )
  })

  it('leaves unattached bare labels as text', () => {
    expect(canonicalizePrompt('Image 3 shows a man', counts(2))).toBe('Image 3 shows a man')
  })
})

describe('referenceSlots', () => {
  const kinds: Dict<MediaKind> = { i1: 'image', i2: 'image', v1: 'video', a1: 'audio' }

  const kindOf = (id: string): MediaKind | undefined => {
    return kinds[id]
  }

  it('numbers slots per kind in reference order', () => {
    const result = referenceSlots(['i1', 'v1', 'i2', 'a1'], kindOf)

    expect(result.counts).toEqual({ image: 2, video: 1, audio: 1 })

    expect([...result.slots]).toEqual([
      ['i1', { kind: 'image', n: 1 }],
      ['v1', { kind: 'video', n: 1 }],
      ['i2', { kind: 'image', n: 2 }],
      ['a1', { kind: 'audio', n: 1 }],
    ])
  })

  it('skips unknown ids without guessing a kind', () => {
    const result = referenceSlots(['i1', 'missing', 'v1'], kindOf)

    expect(result.counts).toEqual({ image: 1, video: 1, audio: 0 })
    expect(result.slots.has('missing')).toBe(false)
  })

  it('finds the id attached at a slot', () => {
    const { slots } = referenceSlots(['i1', 'v1', 'i2'], kindOf)

    expect(idForSlot(slots, { kind: 'image', n: 2 })).toBe('i2')
    expect(idForSlot(slots, { kind: 'audio', n: 1 })).toBeNull()
  })
})
