import { isNil } from 'lodash-es'

import { TITLE_PADDING, TITLE_SCALE, type TitlePlace } from '@/core/editor/title-layout'
import { blockMotion, type TitleState } from '@/core/editor/title-state'

import { paintTitle, type TitlePen } from '../title/draw-title'
import { blurCopy, drawSplit } from '../title/soft-canvas'
import { canvasFont } from '../title/title-font'
import { layoutText, textTop } from '../title/title-text'

export interface TitlePicture {
  state: TitleState | null
  place: TitlePlace

  /** Picture pixels per canvas pixel. */
  scale: number
}

function newCanvas(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')

  canvas.width = Math.max(2, Math.round(width))
  canvas.height = Math.max(2, Math.round(height))

  if (isNil(context)) {
    throw new Error('This webview cannot draw text')
  }

  return context
}

/** Draws one state of a title, with room around it for its light and its movement. */
export function drawTitle(picture: TitlePicture): HTMLCanvasElement {
  const { state, place, scale } = picture
  const { box, bleed } = place
  const width = (box.width + bleed * 2) * scale
  const height = (box.height + bleed * 2) * scale
  const context = newCanvas(width, height)

  if (isNil(state)) {
    return context.canvas
  }

  const letter = place.letter * scale
  const padding = letter * TITLE_PADDING
  const lineWidth = box.width * scale - padding * 2
  const layout = layoutText(state, lineWidth / letter)
  const block = blockMotion(state)

  const pen: TitlePen = {
    context,
    state,
    layout,
    letter,
    left: bleed * scale + padding,
    top: bleed * scale + textTop(state, layout) * letter,
    width: lineWidth,
  }

  context.font = canvasFont(state.look, letter)
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.lineJoin = 'round'
  context.globalAlpha = Math.max(0, Math.min(1, block.alpha))
  context.translate(width / 2 + block.dx * letter, height / 2 + block.dy * letter)
  context.rotate(block.turn)
  context.scale(block.scale, block.scale)
  context.translate(width / -2, height / -2)
  paintTitle(pen)

  const split = (state.look.split / 100) * TITLE_SCALE.split + block.split
  const blur = Math.hypot((state.look.blur / 100) * TITLE_SCALE.blur, block.blur)

  return blurCopy(drawSplit(context.canvas, split * letter), blur * letter)
}
