import type { RgbaPixels } from '@/server/tools/mask/pixels'

interface SeamRect {
  left: number
  top: number
  width: number
  height: number
}

export interface SeamStructureFixture {
  source: RgbaPixels
  model: RgbaPixels
  base: Buffer
  alpha: Uint8Array
  width: number
  height: number
  bandPx: number
  mask: SeamRect
  object: SeamRect
}

interface FixtureBuildParams {
  isStructured: boolean
}

interface InsideParams {
  rect: SeamRect
  x: number
  y: number
}

interface PixelWriteParams {
  index: number
  x: number
  y: number
  isStructured: boolean
  sourceData: Buffer
  modelData: Buffer
  base: Buffer
  alpha: Uint8Array
}

const SEAM_WIDTH = 192
const SEAM_HEIGHT = 144
const SEAM_BAND_PX = 16
const SEAM_MASK: SeamRect = { left: 32, top: 24, width: 128, height: 96 }
const SEAM_OBJECT: SeamRect = { left: 150, top: 50, width: 4, height: 44 }

const MISMATCH_COLOR: readonly [number, number, number] = [235, 55, 45]

function isInside(params: InsideParams): boolean {
  const { rect, x, y } = params

  return x >= rect.left && x < rect.left + rect.width && y >= rect.top && y < rect.top + rect.height
}

function sourceColor(x: number, y: number): [number, number, number] {
  return [40 + Math.round(x * 0.5), 50 + Math.round(y * 0.8), 90 + Math.round((x + y) * 0.2)]
}

function modelColor(params: { x: number; y: number; isMismatch: boolean }): number[] {
  const { x, y, isMismatch } = params

  if (isMismatch) {
    return [...MISMATCH_COLOR]
  }

  return sourceColor(x, y)
}

function writePixel(params: PixelWriteParams): void {
  const { index, x, y, isStructured, sourceData, modelData, base, alpha } = params
  const offset = index * 4
  const source = sourceColor(x, y)
  const isMismatch = isStructured && isInside({ rect: SEAM_OBJECT, x, y })
  const model = modelColor({ x, y, isMismatch })
  const isInMask = isInside({ rect: SEAM_MASK, x, y })

  sourceData[offset] = source[0]
  sourceData[offset + 1] = source[1]
  sourceData[offset + 2] = source[2]
  sourceData[offset + 3] = 255
  modelData[offset] = model[0] ?? 0
  modelData[offset + 1] = model[1] ?? 0
  modelData[offset + 2] = model[2] ?? 0
  modelData[offset + 3] = 255
  alpha[index] = isInMask ? 255 : 0

  // The base is the model inside the mask and the source outside it.
  const baseColor = isInMask ? model : source

  base[offset] = baseColor[0] ?? 0
  base[offset + 1] = baseColor[1] ?? 0
  base[offset + 2] = baseColor[2] ?? 0
  base[offset + 3] = 255
}

/**
 * Deterministic source, aligned model and border base with one mismatched
 * red structure inside the right border band, at the nominal seam distance.
 */
export function buildSeamStructureFixture(params: FixtureBuildParams): SeamStructureFixture {
  const { isStructured } = params
  const width = SEAM_WIDTH
  const height = SEAM_HEIGHT
  const sourceData = Buffer.alloc(width * height * 4)
  const modelData = Buffer.alloc(width * height * 4)
  const base = Buffer.alloc(width * height * 4)
  const alpha = new Uint8Array(width * height)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      writePixel({
        index: y * width + x,
        x,
        y,
        isStructured,
        sourceData,
        modelData,
        base,
        alpha,
      })
    }
  }

  return {
    source: { data: sourceData, width, height },
    model: { data: modelData, width, height },
    base,
    alpha,
    width,
    height,
    bandPx: SEAM_BAND_PX,
    mask: SEAM_MASK,
    object: SEAM_OBJECT,
  }
}
