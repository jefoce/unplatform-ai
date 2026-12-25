import { z } from 'zod'

import type { PixelSize } from '../media/geometry'
import { PercentSchema } from './value-schemas'

export const MASK_SHAPES = ['rectangle', 'ellipse', 'split', 'band'] as const

export type MaskShape = (typeof MASK_SHAPES)[number]

export const MASK_LABELS = {
  rectangle: 'Rectangle',
  ellipse: 'Circle',
  split: 'Split',
  band: 'Band',
} satisfies Record<MaskShape, string>

export const MASK_SIZE_MIN = 0.02
export const MASK_SIZE_MAX = 2

const MaskSideSchema = z.number().min(MASK_SIZE_MIN).max(MASK_SIZE_MAX)

/**
 * A shape that cuts a picture. Everything is a share of the picture, so the mask moves, zooms and
 * turns with its clip and never changes over time.
 */
export const ClipMaskSchema = z.object({
  shape: z.enum(MASK_SHAPES),

  /** Middle of the shape. */
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: MaskSideSchema,
  height: MaskSideSchema,

  /** Degrees, clockwise. */
  turn: z.number().min(-180).max(180).default(0),

  /** Corners of a rectangle. */
  round: PercentSchema.default(0),
  feather: PercentSchema.default(0),
  isInverted: z.boolean().default(false),
})

export type ClipMask = z.infer<typeof ClipMaskSchema>

/** Side of a new shape, share of the shorter side of the picture. */
const NEW_SIDE = 0.6

/** A new shape in the middle. A circle is round, whatever the picture is. */
export function newMask(shape: MaskShape, picture: PixelSize): ClipMask {
  const side = NEW_SIDE * Math.min(picture.width, picture.height)
  let width = NEW_SIDE

  if (shape === 'ellipse') {
    width = side / picture.width
  }

  return {
    shape,
    x: 0.5,
    y: 0.5,
    width,
    height: side / picture.height,
    turn: 0,
    round: 0,
    feather: 0,
    isInverted: false,
  }
}

/** Half width of the softest edge, share of the picture height. */
export const MASK_FEATHER = 0.25

interface MaskPoint {
  x: number
  y: number
}

interface EdgePlace {
  at: MaskPoint

  /** Width of the picture in picture heights. */
  ratio: number
}

/** Distance to the edge in picture heights. Negative inside of the shape. */
function edgeDistance(mask: ClipMask, place: EdgePlace): number {
  const { at, ratio } = place
  const { shape, round } = mask
  const halfX = (mask.width * ratio) / 2
  const halfY = mask.height / 2
  const shortest = Math.min(halfX, halfY)

  switch (shape) {
    case 'rectangle': {
      const corner = (round / 100) * shortest
      const x = Math.abs(at.x) - halfX + corner
      const y = Math.abs(at.y) - halfY + corner

      return Math.hypot(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0) - corner
    }

    case 'ellipse': {
      return (Math.hypot(at.x / halfX, at.y / halfY) - 1) * shortest
    }

    case 'split': {
      return at.y
    }

    case 'band': {
      return Math.abs(at.y) - halfY
    }
  }
}

interface MaskSpot {
  spot: MaskPoint
  picture: PixelSize
}

/** Share of the picture that stays at one spot, 0 to 1. The preview shader runs the same steps. */
function maskAlpha(mask: ClipMask, place: MaskSpot): number {
  const { spot, picture } = place
  const ratio = picture.width / picture.height
  const angle = (mask.turn * Math.PI) / 180
  const x = (spot.x - mask.x) * ratio
  const y = spot.y - mask.y

  const turned = {
    x: x * Math.cos(angle) + y * Math.sin(angle),
    y: y * Math.cos(angle) - x * Math.sin(angle),
  }

  // Without a soft edge one pixel is mixed, so the line has no steps.
  const soft = Math.max((mask.feather / 100) * MASK_FEATHER, 0.75 / picture.height)
  const share = (edgeDistance(mask, { at: turned, ratio }) + soft) / (soft * 2)
  const outside = Math.min(1, Math.max(0, share))
  const alpha = 1 - outside * outside * (3 - 2 * outside)

  if (mask.isInverted) {
    return 1 - alpha
  }

  return alpha
}

/** The mask as gray pixels, white where the picture stays. */
export function maskPixels(mask: ClipMask, picture: PixelSize): Uint8Array {
  const { width, height } = picture
  const pixels = new Uint8Array(width * height)

  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const spot = { x: (column + 0.5) / width, y: (row + 0.5) / height }

      pixels[row * width + column] = Math.round(maskAlpha(mask, { spot, picture }) * 255)
    }
  }

  return pixels
}
