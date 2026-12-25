import { isNil, last, range, sortBy, sumBy } from 'lodash-es'

import type { PixelSize } from '../media/geometry'
import { CUE_WORDS_MAX, type TitleCue } from './title-schema'
import type { EditorClip } from './types'

/** One spoken word of a source file. */
export interface SpokenWord {
  text: string
  fromSec: number
  toSec: number
}

/** The same word on the timeline. */
interface TimedWord {
  text: string
  frame: number
  endFrame: number
}

const PAUSE_SEC = 0.6
const HOLD_SEC = 0.4
const CUE_SEC_MAX = 5

/** Letters of two lines. A tall video has room for much shorter ones. */
const CHARS_WIDE = 64
const CHARS_TALL = 30

export function captionChars(size: PixelSize): number {
  if (size.width >= size.height) {
    return CHARS_WIDE
  }

  return CHARS_TALL
}

interface SpokenSource {
  words: SpokenWord[]
  fps: number
}

/** Words of a source that the clip plays, at their place on the timeline. */
export function clipWords(clip: EditorClip, spoken: SpokenSource): TimedWord[] {
  const { words, fps } = spoken

  const at = (sec: number): number => {
    return clip.startFrame + Math.round(((sec - clip.sourceInSec) / clip.speed) * fps)
  }

  const end = clip.startFrame + clip.durationFrames

  return words
    .map((word) => {
      return { text: word.text, frame: at(word.fromSec), endFrame: Math.min(end, at(word.toSec)) }
    })
    .filter((word) => {
      return word.frame >= clip.startFrame && word.frame < end
    })
}

interface CueLimits {
  fps: number
  chars: number

  /** First frame of the captions clip. */
  fromFrame: number
}

interface WordPair {
  before: TimedWord
  next: TimedWord
}

/** The words belong to different sentences, or there is silence between them. */
function isApart(pair: WordPair, fps: number): boolean {
  const { before, next } = pair

  return /[.!?\u2026]$/u.test(before.text) || next.frame - before.endFrame > PAUSE_SEC * fps
}

/** Words that are said in one go. A caption never holds words of two of them. */
function phrasesOf(words: TimedWord[], fps: number): TimedWord[][] {
  const phrases: TimedWord[][] = []

  for (const word of words) {
    const phrase = last(phrases)
    const before = last(phrase)

    if (isNil(phrase) || isNil(before) || isApart({ before, next: word }, fps)) {
      phrases.push([word])
    } else {
      phrase.push(word)
    }
  }

  return phrases
}

interface CueSpan {
  words: TimedWord[]

  /** First word, and the one after the last. */
  from: number
  to: number
}

/** Reading stops badly after a short word such as "the" or "to", in most languages. */
const SHORT_WORD = 3
const SHORT_COST = 0.25
const COMMA_GAIN = 0.12

/** Every caption costs a little, so there are no more of them than needed. */
const CUE_COST = 0.15

/** Letters with the spaces between them. */
function lettersIn(words: TimedWord[]): number {
  return (
    sumBy(words, (word) => {
      return word.text.length + 1
    }) - 1
  )
}

function isTooLong(words: TimedWord[], limits: CueLimits): boolean {
  const { fps, chars } = limits
  const frames = (last(words)?.endFrame ?? 0) - (words[0]?.frame ?? 0)

  return lettersIn(words) > chars || words.length > CUE_WORDS_MAX || frames > CUE_SEC_MAX * fps
}

/** How well a caption may end after this word. Less is better. */
function endingCost(word: string): number {
  if (/[,;:]$/u.test(word)) {
    return -COMMA_GAIN
  }

  return Number(word.length <= SHORT_WORD) * SHORT_COST
}

/** How much a caption with these words would hurt. Infinite when they do not fit. */
function spanCost(span: CueSpan, limits: CueLimits): number {
  const { words, from, to } = span
  const used = words.slice(from, to)

  if (used.length > 1 && isTooLong(used, limits)) {
    return Infinity
  }

  // An empty half looks worse than an empty tenth, so the gap counts double.
  const gap = Math.max(0, 1 - lettersIn(used) / limits.chars) ** 2

  if (to === words.length) {
    return gap + CUE_COST
  }

  return gap + CUE_COST + endingCost(last(used)?.text ?? '')
}

/** Cuts a phrase where it reads best as a whole, not where a line happens to be full. */
function cutPhrase(words: TimedWord[], limits: CueLimits): TimedWord[][] {
  const costs = [0]
  const starts = [0]

  for (const to of range(1, words.length + 1)) {
    let best = Infinity

    for (const from of range(Math.max(0, to - CUE_WORDS_MAX), to)) {
      const cost = (costs[from] ?? Infinity) + spanCost({ words, from, to }, limits)

      if (cost < best) {
        best = cost
        starts[to] = from
      }
    }

    costs[to] = best
  }

  const cues: TimedWord[][] = []
  let to = words.length

  while (to > 0) {
    const from = starts[to] ?? 0

    cues.unshift(words.slice(from, to))
    to = from
  }

  return cues
}

/** Groups words into captions. Their frames count from `fromFrame`. */
export function buildCues(words: TimedWord[], limits: CueLimits): TitleCue[] {
  const { fps, fromFrame } = limits

  const groups = phrasesOf(sortBy(words, 'frame'), fps).flatMap((phrase) => {
    return cutPhrase(phrase, limits)
  })

  return groups.flatMap((group, index) => {
    const [first] = group
    const spokenEnd = last(group)?.endFrame ?? 0
    const nextStart = groups[index + 1]?.[0]?.frame ?? Infinity

    if (isNil(first)) {
      return []
    }

    // A caption stays a moment longer, so short words can be read.
    const endFrame = Math.max(
      first.frame + 1,
      Math.min(nextStart, spokenEnd + Math.round(HOLD_SEC * fps)),
    )

    return [
      {
        frame: first.frame - fromFrame,
        endFrame: endFrame - fromFrame,
        words: group.map(({ text, frame }) => {
          return { text: text.slice(0, 80), frame: frame - fromFrame }
        }),
      },
    ]
  })
}
