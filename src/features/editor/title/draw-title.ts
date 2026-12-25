import { isEmpty, isNil, map } from 'lodash-es'

import { SHAPE_COLOR } from '@/core/editor/colors'
import { TITLE_SCALE } from '@/core/editor/title-layout'
import { pieceMotion, type TitleState } from '@/core/editor/title-state'

import { textHeight, type TextLayout, type TextPiece } from './title-text'

/** Everything the drawing steps share. Lengths are pixels of the picture. */
export interface TitlePen {
  context: CanvasRenderingContext2D
  state: TitleState
  layout: TextLayout

  /** Letter size. */
  letter: number
  left: number
  top: number

  /** Room for one line between the paddings. */
  width: number
}

type PaintStep = (piece: TextPiece) => void

/** Left edge of a line. */
function lineLeft(pen: TitlePen, line: number): number {
  const { state, layout, letter, left, width } = pen
  const free = width - (layout.lineWidths[line] ?? 0) * letter
  const share = { left: 0, center: 0.5, right: 1 }[state.look.align]

  return left + free * share
}

function lineMiddle(pen: TitlePen, line: number): number {
  return pen.top + ((line + 0.5) * pen.state.look.leading * pen.letter) / 100
}

function isHidden(state: TitleState, piece: TextPiece): boolean {
  return state.look.wordStyle === 'reveal' && state.activeWord >= 0 && piece.word > state.activeWord
}

function isActive(state: TitleState, piece: TextPiece): boolean {
  return state.activeWord === piece.word && state.look.wordStyle !== 'reveal'
}

/** Runs a step for every piece, moved to its place. The middle of the piece is the origin. */
function eachPiece(pen: TitlePen, paint: PaintStep): void {
  const { context, state, layout, letter } = pen
  const { pieces } = layout

  for (const [index, piece] of pieces.entries()) {
    const { alpha, dx, dy } = pieceMotion(state, { index, count: pieces.length })
    const x = lineLeft(pen, piece.line) + (piece.x + piece.width / 2) * letter
    const y = lineMiddle(pen, piece.line)
    const isPopping = state.look.wordStyle === 'pop' && isActive(state, piece)
    const scale = 1 + Number(isPopping) * 0.14

    if (alpha <= 0 || isHidden(state, piece)) {
      continue
    }

    context.save()
    context.globalAlpha *= alpha
    context.translate(x + dx * letter, y + dy * letter)
    context.scale(scale, scale)
    paint(piece)
    context.restore()
  }
}

function hexAlpha(color: string, percent: number): string {
  const value = Math.round((Math.min(100, Math.max(0, percent)) / 100) * 255)

  return color + value.toString(16).padStart(2, '0')
}

/** Letters and their outline in one color, for shadows and light. */
function paintShape(pen: TitlePen): PaintStep {
  const { context, state, letter } = pen
  const outline = (state.look.outline / 100) * TITLE_SCALE.outline * letter

  return (piece) => {
    if (outline > 0) {
      context.lineWidth = outline * 2
      context.strokeText(piece.text, 0, 0)
    }

    context.fillText(piece.text, 0, 0)
  }
}

/**
 * Only the shadow of the letters. They are drawn far outside the picture and their shadow
 * is moved back, so it stays soft in webviews without canvas filters.
 */
function drawShadowOnly(pen: TitlePen, shadow: ShadowStyle): void {
  const { context } = pen
  const away = context.canvas.width * 2 + 1000

  context.save()
  context.shadowColor = shadow.color
  context.shadowBlur = shadow.blur
  // Shadow offsets ignore the current transform, the letters do not.
  const { a, b } = context.getTransform()

  context.shadowOffsetX = away * a + shadow.dx
  context.shadowOffsetY = away * b + shadow.dy
  context.translate(-away, 0)
  context.fillStyle = SHAPE_COLOR
  context.strokeStyle = SHAPE_COLOR
  eachPiece(pen, paintShape(pen))
  context.restore()
}

interface ShadowStyle {
  color: string
  blur: number
  dx: number
  dy: number
}

/** Passes of light. One shadow alone is too weak to look like a lamp. */
const GLOW_PASSES = [1, 0.5, 0.22]

function drawLight(pen: TitlePen): void {
  const { state, letter } = pen

  const { shadow, shadowBlur, shadowDistance, shadowAngle, shadowColor, glow, glowColor } =
    state.look

  if (shadow > 0) {
    const distance = (shadowDistance / 100) * TITLE_SCALE.shadowDistance * letter
    const angle = (shadowAngle * Math.PI) / 180

    drawShadowOnly(pen, {
      color: hexAlpha(shadowColor, shadow),
      blur: (shadowBlur / 100) * TITLE_SCALE.shadowBlur * letter,
      dx: Math.cos(angle) * distance,
      dy: Math.sin(angle) * distance,
    })
  }

  if (glow > 0) {
    for (const size of GLOW_PASSES) {
      const blur = size * TITLE_SCALE.glow * letter

      drawShadowOnly(pen, { color: hexAlpha(glowColor, glow), blur, dx: 0, dy: 0 })
    }
  }
}

function drawPlate(pen: TitlePen): void {
  const { context, state, layout, letter } = pen
  const { plate, plateColor, plateRound, leading } = state.look

  if (plate === 0 || isEmpty(layout.pieces)) {
    return
  }

  const side = TITLE_SCALE.plate * letter
  const widest = Math.max(...layout.lineWidths) * letter

  const lefts = layout.lineWidths.map((_, line) => {
    return lineLeft(pen, line)
  })

  const height = textHeight(layout, leading) * letter + side * 0.5
  const left = Math.min(...lefts) - side
  const radius = (plateRound / 100) * (height / layout.lineWidths.length) * 0.5

  context.fillStyle = hexAlpha(plateColor, plate)
  context.beginPath()
  context.roundRect(left, pen.top - side * 0.25, widest + side * 2, height, radius)
  context.fill()
}

/** Colored box behind the spoken word. */
function drawWordPlate(pen: TitlePen): void {
  const { context, state, letter } = pen
  const { wordStyle, wordColor, leading } = state.look

  if (wordStyle !== 'plate') {
    return
  }

  const words = pen.layout.pieces.filter((piece) => {
    return isActive(state, piece)
  })

  const [first] = words

  if (isNil(first)) {
    return
  }

  const from = Math.min(...map(words, 'x'))

  const to = Math.max(
    ...words.map((piece) => {
      return piece.x + piece.width
    }),
  )

  const height = Math.min(1.16, leading / 100) * letter
  const x = lineLeft(pen, first.line) + from * letter - letter * 0.12

  context.fillStyle = wordColor
  context.beginPath()

  context.roundRect(
    x,
    lineMiddle(pen, first.line) - height / 2,
    (to - from + 0.24) * letter,
    height,
    letter * 0.16,
  )

  context.fill()
}

function letterFill(pen: TitlePen, piece: TextPiece): string | CanvasGradient {
  const { context, state, letter } = pen
  const { color, endColor, wordColor, wordStyle } = state.look

  if (isActive(state, piece) && (wordStyle === 'color' || wordStyle === 'pop')) {
    return wordColor
  }

  if (isNil(endColor)) {
    return color
  }

  const gradient = context.createLinearGradient(0, letter * -0.42, 0, letter * 0.42)

  gradient.addColorStop(0, color)
  gradient.addColorStop(1, endColor)

  return gradient
}

function drawLetters(pen: TitlePen): void {
  const { context, state, letter } = pen
  const outline = (state.look.outline / 100) * TITLE_SCALE.outline * letter

  if (outline > 0) {
    context.strokeStyle = state.look.outlineColor
    context.lineWidth = outline * 2

    eachPiece(pen, (piece) => {
      context.strokeText(piece.text, 0, 0)
    })
  }

  eachPiece(pen, (piece) => {
    context.fillStyle = letterFill(pen, piece)
    context.fillText(piece.text, 0, 0)
  })
}

/** Background first, then light, then letters. */
export function paintTitle(pen: TitlePen): void {
  drawPlate(pen)
  drawLight(pen)
  drawWordPlate(pen)
  drawLetters(pen)
}
