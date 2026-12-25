import { isEmpty, isNil, last } from 'lodash-es'

import { TITLE_PADDING, titleHeight } from '@/core/editor/title-layout'
import type { ClipTitle } from '@/core/editor/title-schema'
import {
  type PieceKind,
  pieceKind,
  type TitleLook,
  type TitleState,
} from '@/core/editor/title-state'

import { canvasFont } from './title-font'

const PROBE_PX = 100

/** One letter, word or line that moves on its own. Places are shares of the letter size. */
export interface TextPiece {
  text: string
  x: number
  width: number
  line: number

  /** Place of the word in a caption. */
  word: number
}

export interface TextLayout {
  pieces: TextPiece[]
  lineWidths: number[]
}

let probe: CanvasRenderingContext2D | null = null

function probeContext(): CanvasRenderingContext2D {
  probe ??= document.createElement('canvas').getContext('2d')

  if (isNil(probe)) {
    throw new Error('This webview cannot draw text')
  }

  return probe
}

const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

function lettersOf(text: string): string[] {
  return Array.from(letters.segment(text), (part) => {
    return part.segment
  })
}

/** Width of a text in letter sizes. Spacing goes after every letter but the last. */
function widthOf(text: string, look: TitleLook): number {
  const context = probeContext()

  context.font = canvasFont(look, PROBE_PX)

  const gaps = Math.max(0, lettersOf(text).length - 1)

  return context.measureText(text).width / PROBE_PX + (gaps * look.spacing) / 100
}

function shownText(text: string, look: TitleLook): string {
  if (look.isUpper) {
    return text.toLocaleUpperCase()
  }

  return text
}

interface SplitText {
  text: string

  /** Letters before it in the line. */
  before: string
  word: number
}

function wordsOf(line: string): SplitText[] {
  return Array.from(line.matchAll(/\S+/g), (match, word) => {
    return { text: match[0], before: line.slice(0, match.index), word }
  })
}

function splitLine(line: string, kind: PieceKind): SplitText[] {
  if (kind === 'line') {
    return [{ text: line, before: '', word: 0 }]
  }

  const words = wordsOf(line)

  if (kind === 'word') {
    return words
  }

  return words.flatMap(({ text, before, word }) => {
    let done = before

    return lettersOf(text).map((letter) => {
      const piece = { text: letter, before: done, word }

      done += letter

      return piece
    })
  })
}

/** Hebrew, Arabic and other scripts that run from right to left. Their letters join. */
const RIGHT_TO_LEFT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/u

/** Where a piece starts. Measuring all letters before it keeps the kerning. */
function startOf(before: string, look: TitleLook): number {
  if (before === '') {
    return 0
  }

  return widthOf(before, look) + look.spacing / 100
}

interface WrapParams {
  look: TitleLook

  /** Widest line, in letter sizes. */
  limit: number
}

/** Fills lines word by word and never leaves one word alone on the last line. */
function wrapWords(words: string[], params: WrapParams): string[] {
  const { look, limit } = params
  const total = widthOf(words.join(' '), look)

  if (total <= limit) {
    return [words.join(' ')]
  }

  const half = Math.min(limit, total * 0.56)
  const lines: string[] = ['']

  for (const word of words) {
    const current = last(lines) ?? ''
    const next = `${current} ${word}`.trim()

    if (isEmpty(current) || widthOf(next, look) <= half) {
      lines[lines.length - 1] = next
    } else {
      lines.push(word)
    }
  }

  return lines
}

interface LineStyle {
  look: TitleLook
  kind: PieceKind
}

/** Parts of one line with their places. A line that reads from the right is mirrored. */
function placeLine(text: string, style: LineStyle): Omit<TextPiece, 'line'>[] {
  const { look, kind } = style
  const isRightToLeft = RIGHT_TO_LEFT.test(text)
  // Joined letters fall apart when they are drawn one by one.
  const isJoined = isRightToLeft && kind === 'letter'
  const parts = isJoined ? 'word' : kind
  const lineWidth = widthOf(text, look)

  return splitLine(text, parts).map(({ text: part, before, word }) => {
    const width = widthOf(part, look)
    const start = startOf(before, look)
    const x = isRightToLeft ? lineWidth - start - width : start

    return { text: part, x, width, word }
  })
}

/** Letters, words or lines of a state with their places. `limit` is the widest line. */
export function layoutText(state: TitleState, limit: number): TextLayout {
  const { look, words } = state

  let lines = state.lines.map((line) => {
    return shownText(line, look)
  })

  if (!isEmpty(words)) {
    const shown = words.map((word) => {
      return shownText(word, look)
    })

    lines = wrapWords(shown, { look, limit })
  }

  // Letter spacing is not a canvas setting in every webview, so spaced letters go one by one.
  const isTight = look.spacing === 0
  const own = pieceKind(state)
  const kind = isTight ? own : 'letter'
  let wordsBefore = 0

  const pieces = lines.flatMap((text, line) => {
    const parts = placeLine(text, { look, kind }).map((piece): TextPiece => {
      return { ...piece, line, word: wordsBefore + piece.word }
    })

    wordsBefore += wordsOf(text).length

    return parts
  })

  return {
    pieces,
    lineWidths: lines.map((line) => {
      return widthOf(line, look)
    }),
  }
}

/** Width over height of a title, so its box always fits the text. */
export function titleRatio(title: ClipTitle): number {
  const lines = title.text.split('\n').map((line) => {
    return widthOf(shownText(line, title), title)
  })

  return (Math.max(...lines, 0.1) + TITLE_PADDING * 2) / titleHeight(title)
}

/** Free height above the first line, in letter sizes. Captions stand on their lower edge. */
export function textTop(state: TitleState, layout: TextLayout): number {
  const { leading } = state.look
  const isCaption = !isEmpty(state.words)
  const missing = Number(isCaption) * Math.max(0, 2 - layout.lineWidths.length)

  return TITLE_PADDING + (missing * leading) / 100
}

export function textHeight(layout: TextLayout, leading: number): number {
  return (layout.lineWidths.length * leading) / 100
}
