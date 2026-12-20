import { isNil } from 'lodash-es'
import { z } from 'zod'

import { IMAGE_REFERENCE_MAX_SIDE_PX, MASK_AREA_CONTEXT } from '../constants'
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
 * area box plus surrounding context. The composite applies the inverse of
 * this, never a guess.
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

interface ExpandAxisParams {
  start: number
  side: number
  sourceSide: number
  maxSide: number
}

interface AxisSpan {
  start: number
  width: number
}

/**
 * Expands one axis by the minimum context on each side, clamped to the source
 * and the request side limit while keeping the region fully inside.
 */
function expandAxis(params: ExpandAxisParams): AxisSpan {
  const { start, side, sourceSide, maxSide } = params
  const pad = Math.ceil(side * MASK_AREA_CONTEXT)
  let left = Math.max(0, start - pad)
  let right = Math.min(sourceSide, start + side + pad)
  const limit = Math.min(maxSide, sourceSide)
  const excess = right - left - limit

  if (excess <= 0) {
    return { start: left, width: right - left }
  }

  const leftRoom = start - left
  const rightRoom = right - (start + side)
  let trimLeft = Math.min(leftRoom, Math.ceil(excess / 2))
  let trimRight = Math.min(rightRoom, excess - trimLeft)
  let remaining = excess - trimLeft - trimRight

  if (remaining > 0) {
    const extra = Math.min(leftRoom - trimLeft, remaining)

    trimLeft += extra
    remaining -= extra
  }

  if (remaining > 0) {
    trimRight += Math.min(rightRoom - trimRight, remaining)
  }

  left += trimLeft
  right -= trimRight

  return { start: left, width: right - left }
}

/**
 * The frame an area request carries: the box plus surrounding context, so the
 * model sees pixels around the edit. Clamped to source bounds and the max side.
 */
export function areaFrameFor(params: AreaFrameParams): MaskFrame {
  const { source, box } = params

  const horizontal = expandAxis({
    start: box.x,
    side: box.width,
    sourceSide: source.width,
    maxSide: IMAGE_REFERENCE_MAX_SIDE_PX,
  })

  const vertical = expandAxis({
    start: box.y,
    side: box.height,
    sourceSide: source.height,
    maxSide: IMAGE_REFERENCE_MAX_SIDE_PX,
  })

  return {
    mode: 'area-crop',
    sourceWidth: source.width,
    sourceHeight: source.height,
    frameWidth: horizontal.width,
    frameHeight: vertical.width,
    padX: 0,
    padY: 0,
    box: {
      x: horizontal.start,
      y: vertical.start,
      width: horizontal.width,
      height: vertical.width,
    },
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
