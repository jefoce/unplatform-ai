import 'server-only'

import type { PixelBounds } from './band-blend'
import type { RgbaPixels } from './pixels'

export const HALF_SCALE = 2

interface HalfSceneParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  geometric: Uint8Array
  rect: PixelBounds
}

export interface HalfScene {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  geometric: Uint8Array
  rect: PixelBounds
  width: number
  height: number
}

interface HalfSceneBuildParams {
  params: HalfSceneParams
  width: number
  height: number
}

interface BlockParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  geometric: Uint8Array
  left: number
  top: number
  rect: PixelBounds
}

interface BlockFillParams {
  scene: HalfScene
  target: number
  block: BlockResult
}

interface BlockResult {
  alpha: number
  geometric: number
  source: number[]
  model: number[]
}

interface SamplePixelParams {
  pixels: RgbaPixels
  left: number
  top: number
}

interface HalfRectParams {
  bounds: PixelBounds
  width: number
  height: number
}

export function halfRect(params: HalfRectParams): PixelBounds {
  const { bounds, width, height } = params

  return {
    left: Math.max(0, bounds.left - HALF_SCALE),
    top: Math.max(0, bounds.top - HALF_SCALE),
    right: Math.min(width, bounds.right + 1 + HALF_SCALE),
    bottom: Math.min(height, bounds.bottom + 1 + HALF_SCALE),
  }
}

function samplePixel(params: SamplePixelParams): number[] {
  const { pixels, left, top } = params
  const values: number[] = []
  const offset = (top * pixels.width + left) * 4

  for (let channel = 0; channel < 4; channel += 1) {
    values.push(pixels.data[offset + channel] ?? 0)
  }

  return values
}

function blockResult(params: BlockParams): BlockResult {
  const { source, model, alpha, geometric, left, top, rect } = params
  let alphaSum = 0
  let geometricSum = 0
  let count = 0
  const sourceSum = [0, 0, 0, 0]
  const modelSum = [0, 0, 0, 0]

  for (let dy = 0; dy < HALF_SCALE; dy += 1) {
    for (let dx = 0; dx < HALF_SCALE; dx += 1) {
      const x = Math.min(rect.right - 1, left + dx)
      const y = Math.min(rect.bottom - 1, top + dy)
      const index = y * source.width + x
      const sourcePixel = samplePixel({ pixels: source, left: x, top: y })
      const modelPixel = samplePixel({ pixels: model, left: x, top: y })

      alphaSum += alpha[index] ?? 0
      geometricSum += geometric[index] ?? 0
      count += 1

      for (let channel = 0; channel < 4; channel += 1) {
        sourceSum[channel] = (sourceSum[channel] ?? 0) + (sourcePixel[channel] ?? 0)
        modelSum[channel] = (modelSum[channel] ?? 0) + (modelPixel[channel] ?? 0)
      }
    }
  }

  return {
    alpha: Math.round(alphaSum / count),
    geometric: Math.round(geometricSum / count),
    source: sourceSum.map((value) => {
      return Math.round(value / count)
    }),
    model: modelSum.map((value) => {
      return Math.round(value / count)
    }),
  }
}

function fillBlock(params: BlockFillParams): void {
  const { scene, target, block } = params

  scene.alpha[target] = block.alpha
  scene.geometric[target] = block.geometric

  for (let channel = 0; channel < 4; channel += 1) {
    scene.source.data[target * 4 + channel] = block.source[channel] ?? 0
    scene.model.data[target * 4 + channel] = block.model[channel] ?? 0
  }
}

export function buildHalfScene(params: HalfSceneBuildParams): HalfScene {
  const { params: inputs, width, height } = params
  const { source, model, alpha, geometric, rect } = inputs

  const scene: HalfScene = {
    source: { data: Buffer.alloc(width * height * 4), width, height },
    model: { data: Buffer.alloc(width * height * 4), width, height },
    alpha: new Uint8Array(width * height),
    geometric: new Uint8Array(width * height),
    rect,
    width,
    height,
  }

  for (let hy = 0; hy < height; hy += 1) {
    const top = Math.min(rect.bottom - 1, rect.top + hy * HALF_SCALE)

    for (let hx = 0; hx < width; hx += 1) {
      const left = Math.min(rect.right - 1, rect.left + hx * HALF_SCALE)
      const target = hy * width + hx
      const block = blockResult({ source, model, alpha, geometric, left, top, rect })

      fillBlock({ scene, target, block })
    }
  }

  return scene
}
