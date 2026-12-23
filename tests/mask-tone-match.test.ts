import { describe, expect, it } from 'vitest'

import {
  alphaSupportBox,
  maskBorderDistances,
  type SupportBox,
} from '@/server/tools/mask/border-distance'
import type { RgbaPixels } from '@/server/tools/mask/pixels'
import { matchBandTone } from '@/server/tools/mask/tone-match'

const WIDTH = 64
const HEIGHT = 48
const BAND_PX = 10
const MASK = { left: 12, top: 10, width: 40, height: 28 } as const
const OFFSET: readonly [number, number, number] = [24, -18, 12]

interface ToneFixture {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
}

interface PatchParams {
  data: Buffer
  x: number
  y: number
  width: number
  height: number
}

interface BandScanParams {
  fixture: ToneFixture
  result: Buffer
  box: SupportBox
  distances: Float64Array
}

interface BandPixelParams {
  x: number
  y: number
  box: SupportBox
  distances: Float64Array
}

function isInsideMask(x: number, y: number): boolean {
  return x >= MASK.left && x < MASK.left + MASK.width && y >= MASK.top && y < MASK.top + MASK.height
}

function sourceColor(x: number, y: number): [number, number, number] {
  return [40 + Math.round(x * 1.2), 60 + Math.round(y * 1.5), 90]
}

function modelColor(x: number, y: number): [number, number, number] {
  const source = sourceColor(x, y)
  const detail = (x + y) % 2 === 0 ? 10 : -10

  return [
    (source[0] ?? 0) + (OFFSET[0] ?? 0) + detail,
    (source[1] ?? 0) + (OFFSET[1] ?? 0) + detail,
    (source[2] ?? 0) + (OFFSET[2] ?? 0) + detail,
  ]
}

function buildFixture(): ToneFixture {
  const sourceData = Buffer.alloc(WIDTH * HEIGHT * 4)
  const modelData = Buffer.alloc(WIDTH * HEIGHT * 4)
  const alpha = new Uint8Array(WIDTH * HEIGHT)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const index = y * WIDTH + x
      const offset = index * 4
      const source = sourceColor(x, y)
      const model = modelColor(x, y)

      sourceData[offset] = source[0]
      sourceData[offset + 1] = source[1]
      sourceData[offset + 2] = source[2]
      sourceData[offset + 3] = 255
      modelData[offset] = model[0]
      modelData[offset + 1] = model[1]
      modelData[offset + 2] = model[2]
      modelData[offset + 3] = 255
      alpha[index] = isInsideMask(x, y) ? 255 : 0
    }
  }

  return {
    source: { data: sourceData, width: WIDTH, height: HEIGHT },
    model: { data: modelData, width: WIDTH, height: HEIGHT },
    alpha,
  }
}

function matchFixture(fixture: ToneFixture, bandPx = BAND_PX) {
  return matchBandTone({
    source: fixture.source,
    model: fixture.model,
    alpha: fixture.alpha,
    width: WIDTH,
    height: HEIGHT,
    bandPx,
  })
}

function meanRgb(params: PatchParams): [number, number, number] {
  const { data, x, y, width, height } = params
  let red = 0
  let green = 0
  let blue = 0
  let count = 0

  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const offset = ((y + row) * WIDTH + x + column) * 4

      red += data[offset] ?? 0
      green += data[offset + 1] ?? 0
      blue += data[offset + 2] ?? 0
      count += 1
    }
  }

  return [red / count, green / count, blue / count]
}

function rgbDistance(first: readonly number[], second: readonly number[]): number {
  const dr = (first[0] ?? 0) - (second[0] ?? 0)
  const dg = (first[1] ?? 0) - (second[1] ?? 0)
  const db = (first[2] ?? 0) - (second[2] ?? 0)

  return Math.sqrt(dr * dr + dg * dg + db * db)
}

function isSamePixel(first: Buffer, second: Buffer, offset: number): boolean {
  return (
    first[offset] === second[offset] &&
    first[offset + 1] === second[offset + 1] &&
    first[offset + 2] === second[offset + 2] &&
    first[offset + 3] === second[offset + 3]
  )
}

function isPixelInBand(params: BandPixelParams): boolean {
  const { x, y, box, distances } = params

  if (!isInsideMask(x, y)) {
    return false
  }

  const distance = distances[(y - box.top) * box.width + (x - box.left)] ?? 0

  return distance < BAND_PX
}

function scanBandChanges(params: BandScanParams): number {
  const { fixture, result, box, distances } = params
  let changedInside = 0

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const offset = (y * WIDTH + x) * 4
      const isInBand = isPixelInBand({ x, y, box, distances })
      const isSame = isSamePixel(fixture.model.data, result, offset)

      if (!isInBand) {
        expect(isSame, `pixel ${String(x)},${String(y)} outside band`).toBe(true)
        continue
      }

      if (!isSame) {
        changedInside += 1
      }
    }
  }

  return changedInside
}

describe('Natural band low-frequency tone match', () => {
  it('corrects the low-frequency tone inside the band and keeps high-frequency detail', () => {
    const fixture = buildFixture()
    const result = matchFixture(fixture)

    expect(result.tone).toBe('matched')

    const patch = { x: MASK.left + 1, y: MASK.top + 4, width: 1, height: 16 }
    const sourceMean = meanRgb({ ...patch, data: fixture.source.data })
    const modelMean = meanRgb({ ...patch, data: fixture.model.data })
    const matchedMean = meanRgb({ ...patch, data: result.model.data })
    const before = rgbDistance(modelMean, sourceMean)
    const after = rgbDistance(matchedMean, sourceMean)

    expect(before).toBeGreaterThan(20)
    expect(after).toBeLessThan(before * 0.7)

    const x = MASK.left + 1
    const y = MASK.top + 4
    const firstOffset = (y * WIDTH + x) * 4
    const secondOffset = ((y + 1) * WIDTH + x) * 4

    for (let channel = 0; channel < 3; channel += 1) {
      const modelStep =
        (fixture.model.data[secondOffset + channel] ?? 0) -
        (fixture.model.data[firstOffset + channel] ?? 0)

      const matchedStep =
        (result.model.data[secondOffset + channel] ?? 0) -
        (result.model.data[firstOffset + channel] ?? 0)

      expect(Math.abs(matchedStep - modelStep)).toBeLessThanOrEqual(3)
    }
  })

  it('keeps pixels outside the band and the alpha support byte-equal', () => {
    const fixture = buildFixture()
    const result = matchFixture(fixture)
    const box = alphaSupportBox({ alpha: fixture.alpha, width: WIDTH, height: HEIGHT })

    expect(box).not.toBeNull()

    if (box === null) {
      return
    }

    const distances = maskBorderDistances({
      alpha: fixture.alpha,
      width: WIDTH,
      height: HEIGHT,
      box,
    })

    const changedInside = scanBandChanges({
      fixture,
      result: result.model.data,
      box,
      distances,
    })

    expect(changedInside).toBeGreaterThan(0)
  })

  it('is deterministic', () => {
    const fixture = buildFixture()
    const first = matchFixture(fixture)
    const second = matchFixture(fixture)

    expect(first.model.data.equals(second.model.data)).toBe(true)
  })

  it('reports none and leaves the model unchanged without a usable band', () => {
    const fixture = buildFixture()
    const result = matchFixture(fixture, 0)

    expect(result.tone).toBe('none')
    expect(result.model.data.equals(fixture.model.data)).toBe(true)
  })
})
