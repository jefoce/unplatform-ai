import { map, sumBy } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { addCaptions } from '@/core/editor/caption-edits'
import { buildCues, clipWords } from '@/core/editor/captions'
import { speechChunks } from '@/core/editor/speech-chunks'
import { cueText } from '@/core/editor/title-cues'

import { readTokens, tokensToWords } from '../src/server/tools/speech/transducer.mjs'
import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const FPS = 24

/** Words of 0.3 seconds, one every 0.4 seconds. */
function spoken(text: string, fromSec = 0) {
  return text.split(' ').map((word, index) => {
    const start = fromSec + index * 0.4

    return { text: word, fromSec: start, toSec: start + 0.3 }
  })
}

function cuesOf(text: string, chars = 30) {
  const words = clipWords(clip({ durationFrames: 2000 }), { words: spoken(text), fps: FPS })

  return buildCues(words, { fps: FPS, chars, fromFrame: 0 }).map(cueText)
}

describe('captions', () => {
  it('puts words where the clip plays them', () => {
    const entry = clip({ startFrame: 48, sourceInSec: 1, speed: 2, durationFrames: 24 })

    const words = clipWords(entry, {
      words: [
        { text: 'before', fromSec: 0.5, toSec: 0.9 },
        { text: 'in', fromSec: 2, toSec: 2.2 },
        { text: 'after', fromSec: 3.5, toSec: 4 },
      ],
      fps: FPS,
    })

    expect(words).toEqual([{ text: 'in', frame: 60, endFrame: 62 }])
  })

  it('breaks after a sentence, a pause and a full line', () => {
    expect(cuesOf('One two three. Four five six')).toEqual(['One two three.', 'Four five six'])
    expect(cuesOf('one two three four five six seven eight nine ten')).toHaveLength(2)
  })

  it('leaves no word alone at the end of a sentence', () => {
    const cues = cuesOf('simple editor and I will show captions work.', 38)

    expect(cues.at(-1)?.split(' ').length).toBeGreaterThanOrEqual(3)
  })

  it('never shows two captions at once', () => {
    const words = clipWords(clip({ durationFrames: 2000 }), {
      words: spoken('a b c d e f. g h i j. k l m'),
      fps: FPS,
    })

    const cues = buildCues(words, { fps: FPS, chars: 12, fromFrame: 0 })

    for (const [index, cue] of cues.entries()) {
      expect(cue.endFrame).toBeLessThanOrEqual(cues[index + 1]?.frame ?? Infinity)
      expect(cue.endFrame).toBeGreaterThan(cue.frame)
    }
  })

  it('go on a free track above the picture, or on a new one', () => {
    const cues = [{ frame: 0, endFrame: 20, words: [{ text: 'hi', frame: 0 }] }]
    const blank = clip({ id: 'cap', kind: 'title', trackId: '' })
    const base = clip({})
    const over = clip({ id: 'two', trackId: 'V2' })

    const trackOf = (clips: (typeof base)[]) => {
      const next = addCaptions({ project: project(clips), cues, startFrame: 5, blank })

      return next?.clips.at(-1)?.trackId
    }

    expect(trackOf([base])).toBe('V2')
    expect(trackOf([base, over])).toBe('V3')
  })
})

describe('speech', () => {
  it('cuts a long recording at its quietest places and loses nothing', () => {
    const rate = 1000
    const samples = new Int16Array(60 * rate).fill(5000)

    samples.fill(0, 20 * rate, 20.4 * rate)

    const chunks = speechChunks({ samples, rate })
    const [first] = chunks

    expect(sumBy(chunks, 'sampleCount')).toBe(samples.length)
    expect(first?.sampleCount).toBeGreaterThanOrEqual(20 * rate)
    expect(first?.sampleCount).toBeLessThanOrEqual(20.4 * rate)
  })

  it('joins tokens to words and gives punctuation no time of its own', () => {
    const vocabulary = { tokens: ['\u2581Hel', 'lo', ',', '\u2581you', '<unk>'], blank: 5 }

    const tokens = [
      { id: 0, step: 0, steps: 2 },
      { id: 1, step: 2, steps: 2 },
      { id: 2, step: 40, steps: 1 },
      { id: 4, step: 41, steps: 1 },
      { id: 3, step: 50, steps: 2 },
    ]

    const words = tokensToWords(tokens, vocabulary)

    expect(map(words, 'text')).toEqual(['Hello,', 'you'])
    expect(words[0]?.toSec).toBeCloseTo(0.32)
    expect(words[1]?.fromSec).toBeCloseTo(4)
  })

  it('always moves on, also when the model gets stuck', async () => {
    // Token 0 forever, with a duration of zero.
    const scores = new Float32Array([9, 0, 0, 9, 0])

    class FakeTensor {}

    const session = {
      run: () => {
        return Promise.resolve({ outputs: { data: scores } })
      },
    }

    const tokens = await readTokens({
      ort: { Tensor: FakeTensor } as never,
      session: session as never,
      sound: { data: new Float32Array(3), width: 1, steps: 3, length: 3 },
      vocabulary: { tokens: ['\u2581a', 'b'], blank: 2 },
    })

    expect(tokens).toHaveLength(30)
  })
})
