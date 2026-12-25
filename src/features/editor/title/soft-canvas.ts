import { isNil, range } from 'lodash-es'

import { LIGHT_PARTS } from '@/core/editor/colors'

function sameSize(source: HTMLCanvasElement, scale = 1): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')

  canvas.width = Math.max(1, Math.round(source.width * scale))
  canvas.height = Math.max(1, Math.round(source.height * scale))

  if (isNil(context)) {
    throw new Error('This webview cannot draw text')
  }

  return context
}

const TAPS = 24
const GOLDEN = 2.39996323

/** Blur at a size where the sum of shifted copies looks smooth. */
const WORK_SIGMA = 3

/**
 * Soft copy of a picture. WebKit has no `filter` for canvases, so this adds up shifted copies,
 * the same pattern as the blur of the preview shader.
 */
export function blurCopy(source: HTMLCanvasElement, sigma: number): HTMLCanvasElement {
  if (sigma < 0.4) {
    return source
  }

  const scale = Math.min(1, WORK_SIGMA / sigma)
  const small = sameSize(source, scale)
  const soft = sameSize(small.canvas)

  small.imageSmoothingQuality = 'high'
  small.drawImage(source, 0, 0, small.canvas.width, small.canvas.height)

  const taps = range(TAPS).map((index) => {
    const reach = Math.sqrt((index + 0.5) / TAPS) * 2.2

    return {
      reach: reach * sigma * scale,
      turn: index * GOLDEN,
      weight: Math.exp(-0.5 * reach ** 2),
    }
  })

  const total = taps.reduce((sum, tap) => {
    return sum + tap.weight
  }, 0)

  soft.globalCompositeOperation = 'lighter'

  for (const { reach, turn, weight } of taps) {
    soft.globalAlpha = weight / total
    soft.drawImage(small.canvas, Math.cos(turn) * reach, Math.sin(turn) * reach)
  }

  const large = sameSize(source)

  large.imageSmoothingQuality = 'high'
  large.drawImage(soft.canvas, 0, 0, source.width, source.height)

  return large.canvas
}

/** The picture with only one part of its colors. */
function tinted(source: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const context = sameSize(source)

  context.drawImage(source, 0, 0)
  context.globalCompositeOperation = 'multiply'
  context.fillStyle = color
  context.fillRect(0, 0, source.width, source.height)
  context.globalCompositeOperation = 'destination-in'
  context.drawImage(source, 0, 0)

  return context.canvas
}

/** Pulls red and blue apart, like a bad video signal. */
export function drawSplit(source: HTMLCanvasElement, shift: number): HTMLCanvasElement {
  if (shift < 0.5) {
    return source
  }

  const context = sameSize(source)

  context.globalCompositeOperation = 'lighter'

  for (const [place, color] of LIGHT_PARTS.entries()) {
    context.drawImage(tinted(source, color), (place - 1) * shift, 0)
  }

  return context.canvas
}
