import { isNil } from 'lodash-es'
import { z } from 'zod'

import { parseAspect, type PixelSize } from '../media/geometry'
import { storedEnum } from '../schemas/stored-enum'

const MASK_FRAME_MODES = ['full-frame', 'area-crop'] as const

const MaskBoxSchema = z.object({
  x: z.number().int().min(0),
  y: z.number().int().min(0),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
})

type MaskBox = z.infer<typeof MaskBoxSchema>

/**
 * What the request carried and where the model output lands in the source.
 * `full-frame` pads the source to the requested aspect, `area-crop` sends the
 * area box alone. The composite applies the inverse of this, never a guess.
 */
export const MaskFrameSchema = z.object({
  mode: z.enum(MASK_FRAME_MODES),
  sourceWidth: z.number().int().positive(),
  sourceHeight: z.number().int().positive(),
  frameWidth: z.number().int().positive(),
  frameHeight: z.number().int().positive(),
  padX: z.number().int().min(0),
  padY: z.number().int().min(0),
  box: MaskBoxSchema.nullable(),
})

export type MaskFrame = z.infer<typeof MaskFrameSchema>

export const StoredMaskFrameSchema = MaskFrameSchema.extend({
  mode: storedEnum(MASK_FRAME_MODES),
})

export type StoredMaskFrame = z.infer<typeof StoredMaskFrameSchema>

/**
 * Strict frame from a stored record, dropping a future enum mode.
 */
export function knownMaskFrame(frame: StoredMaskFrame | undefined): MaskFrame | undefined {
  if (isNil(frame) || frame.mode === 'unknown') {
    return undefined
  }

  return { ...frame, mode: frame.mode }
}

interface FullFrameParams {
  source: PixelSize
  aspect: string
}

interface AreaFrameParams {
  source: PixelSize
  box: MaskBox
}

interface Point {
  x: number
  y: number
}

interface PointParams {
  frame: MaskFrame
  point: Point
}

const ASPECT_TOLERANCE = 0.01

function isSameAspect(source: PixelSize, sides: readonly [number, number]): boolean {
  const sourceAspect = source.width / source.height
  const targetAspect = sides[0] / sides[1]

  return (
    Math.abs(sourceAspect - targetAspect) <= Math.max(sourceAspect, targetAspect) * ASPECT_TOLERANCE
  )
}

function centeredPad(outer: number, inner: number): number {
  return Math.max(0, Math.floor((outer - inner) / 2))
}

/**
 * The unpadded full frame of a run that sends the source as it is. The
 * composite maps the model output back one to one.
 */
export function identityFrameFor(source: PixelSize): MaskFrame {
  return {
    mode: 'full-frame',
    sourceWidth: source.width,
    sourceHeight: source.height,
    frameWidth: source.width,
    frameHeight: source.height,
    padX: 0,
    padY: 0,
    box: null,
  }
}

/**
 * The frame a full-image request carries. A different requested aspect pads
 * the source on one axis, so no content is cropped before it is sent.
 */
export function fullFrameFor(params: FullFrameParams): MaskFrame {
  const { source, aspect } = params
  const sides = parseAspect(aspect)
  const base = identityFrameFor(source)

  if (isNil(sides) || isSameAspect(source, sides)) {
    return base
  }

  const targetAspect = sides[0] / sides[1]

  if (source.width / source.height > targetAspect) {
    const frameHeight = Math.max(source.height, Math.round(source.width / targetAspect))

    return {
      ...base,
      frameHeight,
      padY: centeredPad(frameHeight, source.height),
    }
  }

  const frameWidth = Math.max(source.width, Math.round(source.height * targetAspect))

  return {
    ...base,
    frameWidth,
    padX: centeredPad(frameWidth, source.width),
  }
}

/**
 * The frame an area request carries: the box alone, no pad.
 */
export function areaFrameFor(params: AreaFrameParams): MaskFrame {
  const { source, box } = params

  return {
    mode: 'area-crop',
    sourceWidth: source.width,
    sourceHeight: source.height,
    frameWidth: box.width,
    frameHeight: box.height,
    padX: 0,
    padY: 0,
    box,
  }
}

/**
 * A source point in the coordinates the request was sent at.
 */
export function toFramePoint(params: PointParams): Point {
  const { frame, point } = params

  if (frame.mode === 'area-crop' && !isNil(frame.box)) {
    return { x: point.x - frame.box.x, y: point.y - frame.box.y }
  }

  return { x: point.x + frame.padX, y: point.y + frame.padY }
}

/**
 * The inverse of `toFramePoint`, used to place the model result.
 */
export function toSourcePoint(params: PointParams): Point {
  const { frame, point } = params

  if (frame.mode === 'area-crop' && !isNil(frame.box)) {
    return { x: point.x + frame.box.x, y: point.y + frame.box.y }
  }

  return { x: point.x - frame.padX, y: point.y - frame.padY }
}
