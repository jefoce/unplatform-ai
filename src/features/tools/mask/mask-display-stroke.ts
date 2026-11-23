import { isNil } from 'lodash-es'

import { maskStampAlpha } from '@/core/tools/mask/mask-stamp'
import {
  createStrokeSpacer,
  type MaskPoint,
  type StrokeSpacer,
} from '@/core/tools/mask/mask-stroke'

import { TINT } from './mask-raster'

/**
 * Live display radius cap. The stroke end rasterizes every raw point at the source radius.
 */
const MAX_SCREEN_RADIUS_PX = 256
const STAMP_SPACING_RATIO = 0.3
const TEXTURE_CACHE_LIMIT = 12
const HARDNESS_LEVELS = 1000

interface CreateLiveStrokeParams {
  canvas: HTMLCanvasElement
  width: number
  height: number
  radius: number
  hardness: number
  isErase: boolean
  zoomScale: number
}

export interface LiveStrokeSession {
  dab(point: MaskPoint): void
  extend(point: MaskPoint): void
  finish(): MaskPoint[]
  clear(): void
}

interface TextureParams {
  radius: number
  hardness: number
}

const TEXTURES = new Map<string, HTMLCanvasElement>()

function textureKey(params: TextureParams): string {
  return `${Math.max(1, Math.round(params.radius))}|${Math.round(params.hardness * HARDNESS_LEVELS)}`
}

function buildTexture(params: TextureParams): HTMLCanvasElement | null {
  const radius = Math.max(1, Math.round(params.radius))
  const side = radius * 2 + 1
  const texture = document.createElement('canvas')

  texture.width = side
  texture.height = side

  const context = texture.getContext('2d')

  if (isNil(context)) {
    return null
  }

  const image = context.createImageData(side, side)
  const [red, green, blue] = TINT

  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const distance = Math.hypot(x - radius, y - radius)
      const alpha = maskStampAlpha({ distance, radius, hardness: params.hardness })
      const offset = (y * side + x) * 4

      image.data[offset] = red
      image.data[offset + 1] = green
      image.data[offset + 2] = blue
      image.data[offset + 3] = alpha
    }
  }

  context.putImageData(image, 0, 0)

  return texture
}

function stampTexture(params: TextureParams): HTMLCanvasElement | null {
  const key = textureKey(params)
  const cached = TEXTURES.get(key)

  if (!isNil(cached)) {
    return cached
  }

  const texture = buildTexture(params)

  if (isNil(texture)) {
    return null
  }

  if (TEXTURES.size >= TEXTURE_CACHE_LIMIT) {
    const oldest = TEXTURES.keys().next().value

    if (!isNil(oldest)) {
      TEXTURES.delete(oldest)
    }
  }

  TEXTURES.set(key, texture)

  return texture
}

interface SessionState {
  context: CanvasRenderingContext2D
  texture: HTMLCanvasElement
  stampRadius: number
  displayScale: number
  isErase: boolean
  spacer: StrokeSpacer
  points: MaskPoint[]
  last: MaskPoint | null
}

function drawDabs(state: SessionState, points: readonly MaskPoint[]): void {
  const { context, texture, stampRadius, displayScale } = state
  const tintAlpha = TINT[3]
  const blend = state.isErase ? 'destination-out' : 'source-over'

  context.globalCompositeOperation = blend
  context.globalAlpha = tintAlpha / 255

  for (const point of points) {
    const x = point.x * displayScale - stampRadius
    const y = point.y * displayScale - stampRadius

    context.drawImage(texture, x, y)
  }

  context.globalAlpha = 1
  context.globalCompositeOperation = 'source-over'
}

/**
 * Paints one brush stroke on the display-size canvas.
 * The full-resolution mask is not touched until the stroke ends.
 */
export function createLiveStroke(params: CreateLiveStrokeParams): LiveStrokeSession | null {
  const { canvas, width, height, radius, hardness, isErase, zoomScale } = params
  const context = canvas.getContext('2d')

  if (isNil(context) || width <= 0 || height <= 0) {
    return null
  }

  const displayWidth = canvas.clientWidth > 0 ? canvas.clientWidth : canvas.width
  const displayHeight = canvas.clientHeight > 0 ? canvas.clientHeight : canvas.height

  if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
    canvas.width = displayWidth
    canvas.height = displayHeight
  }

  context.clearRect(0, 0, canvas.width, canvas.height)

  const displayScale = canvas.width / width
  const displayRadius = Math.max(1, radius * displayScale)
  const stampRadius = Math.min(displayRadius, MAX_SCREEN_RADIUS_PX / Math.max(1, zoomScale))
  const texture = stampTexture({ radius: Math.max(1, stampRadius), hardness })

  if (isNil(texture)) {
    return null
  }

  const state: SessionState = {
    context,
    texture,
    stampRadius,
    displayScale,
    isErase,
    spacer: createStrokeSpacer(stampRadius * STAMP_SPACING_RATIO),
    points: [],
    last: null,
  }

  return {
    dab(point) {
      state.points.push(point)
      state.last = point
      drawDabs(state, state.spacer.reset(point))
    },
    extend(point) {
      state.points.push(point)

      if (isNil(state.last)) {
        state.last = point
        drawDabs(state, state.spacer.reset(point))

        return
      }

      state.last = point
      drawDabs(state, state.spacer.push(point))
    },
    finish() {
      const points = state.points

      state.points = []
      state.last = null

      return points
    },
    clear() {
      context.clearRect(0, 0, canvas.width, canvas.height)
      state.points = []
      state.last = null
    },
  }
}
