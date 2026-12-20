import { performance } from 'node:perf_hooks'

import { describe, expect, it } from 'vitest'

import { blendBandMultiBand } from '@/server/tools/mask/band-multiband'
import { blendBandPoisson } from '@/server/tools/mask/band-poisson'
import { deltaE76, rgbToLab } from '@/server/tools/mask/color-lab'
import type { RgbaPixels } from '@/server/tools/mask/pixels'

const WIDTH = 2048
const HEIGHT = 2048
const RECT = { left: 768, top: 800, width: 512, height: 448 }
const FEATHER_PX = 12
const RUNS = 3

interface Fixture {
  source: RgbaPixels
  model: RgbaPixels
  geometric: Uint8Array
  alpha: Uint8Array
}

function edgeDistance(x: number, y: number): number {
  const right = RECT.left + RECT.width - 1
  const bottom = RECT.top + RECT.height - 1

  return Math.min(x - RECT.left, right - x, y - RECT.top, bottom - y)
}

function maskAlphaAt(x: number, y: number): number {
  const isInMask =
    x >= RECT.left && x < RECT.left + RECT.width && y >= RECT.top && y < RECT.top + RECT.height

  if (!isInMask) {
    return 0
  }

  const distance = edgeDistance(x, y)

  if (distance >= FEATHER_PX) {
    return 255
  }

  return Math.round(((distance + 1) / FEATHER_PX) * 255)
}

function writeFixturePixel(params: {
  sourceData: Buffer
  modelData: Buffer
  x: number
  y: number
}): void {
  const { sourceData, modelData, x, y } = params
  const offset = (y * WIDTH + x) * 4
  const gradient = 40 + ((x + y) >> 5)
  const green = 60 + ((x >> 4) & 63)
  const blue = 90 + ((y >> 4) & 63)
  const isObject = x < RECT.left + RECT.width - 6 && maskAlphaAt(x, y) > 0

  sourceData[offset] = gradient
  sourceData[offset + 1] = green
  sourceData[offset + 2] = blue
  sourceData[offset + 3] = 255
  modelData[offset] = isObject ? 240 : gradient + 9
  modelData[offset + 1] = isObject ? 60 : green + 4
  modelData[offset + 2] = isObject ? 50 : blue + 2
  modelData[offset + 3] = 255
}

interface FixtureBuffers {
  sourceData: Buffer
  modelData: Buffer
  geometric: Uint8Array
  alpha: Uint8Array
}

function fillFixtureGrid(buffers: FixtureBuffers): void {
  const { sourceData, modelData, geometric } = buffers

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      writeFixturePixel({ sourceData, modelData, x, y })
      geometric[y * WIDTH + x] = maskAlphaAt(x, y)
    }
  }
}

function fillFixtureAlpha(buffers: FixtureBuffers): void {
  const { geometric, alpha } = buffers
  const objectEdge = RECT.left + RECT.width - 6

  for (let y = RECT.top; y < RECT.top + RECT.height; y += 1) {
    for (let x = RECT.left; x < RECT.left + RECT.width; x += 1) {
      const index = y * WIDTH + x
      const value = geometric[index] ?? 0

      if (value > 0 && value < 255) {
        alpha[index] = x < objectEdge ? 255 : 0
      } else {
        alpha[index] = value
      }
    }
  }
}

function buildFixture(): Fixture {
  const size = WIDTH * HEIGHT * 4

  const buffers: FixtureBuffers = {
    sourceData: Buffer.alloc(size),
    modelData: Buffer.alloc(size),
    geometric: new Uint8Array(WIDTH * HEIGHT),
    alpha: new Uint8Array(WIDTH * HEIGHT),
  }

  fillFixtureGrid(buffers)
  fillFixtureAlpha(buffers)

  return {
    source: { data: buffers.sourceData, width: WIDTH, height: HEIGHT },
    model: { data: buffers.modelData, width: WIDTH, height: HEIGHT },
    geometric: buffers.geometric,
    alpha: buffers.alpha,
  }
}

function seamMaxDeltaE(data: Buffer): number {
  const right = RECT.left + RECT.width
  const fromY = RECT.top + RECT.height / 2
  let max = 0

  for (let y = fromY; y < fromY + 32; y += 1) {
    for (let x = right - FEATHER_PX - 2; x < right + 2; x += 1) {
      const here = (y * WIDTH + x) * 4
      const next = here + 4

      const de = deltaE76(
        rgbToLab([data[here] ?? 0, data[here + 1] ?? 0, data[here + 2] ?? 0]),
        rgbToLab([data[next] ?? 0, data[next + 1] ?? 0, data[next + 2] ?? 0]),
      )

      max = Math.max(max, de)
    }
  }

  return max
}

function median(values: number[]): number {
  const sorted = [...values].sort((first, second) => {
    return first - second
  })

  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

describe('mask band blend 2K benchmark', () => {
  it('measures both candidates on a 2048 px fixture', () => {
    const fixture = buildFixture()

    const params = {
      source: fixture.source,
      model: fixture.model,
      geometric: fixture.geometric,
      alpha: fixture.alpha,
    }

    blendBandMultiBand(params)
    blendBandPoisson(params)

    const multiTimes: number[] = []
    const poissonTimes: number[] = []
    let multiMax = 0
    let poissonMax = 0

    for (let run = 0; run < RUNS; run += 1) {
      const multiStart = performance.now()
      const multiOut = blendBandMultiBand(params)

      multiTimes.push(performance.now() - multiStart)

      const poissonStart = performance.now()
      const poissonOut = blendBandPoisson(params)

      poissonTimes.push(performance.now() - poissonStart)

      multiMax = seamMaxDeltaE(multiOut)
      poissonMax = seamMaxDeltaE(poissonOut)
    }

    const multiMedian = median(multiTimes)
    const poissonMedian = median(poissonTimes)

    console.log(
      `mask band 2K: multi-band ${multiMedian.toFixed(1)} ms seam ${multiMax.toFixed(2)}; poisson ${poissonMedian.toFixed(1)} ms seam ${poissonMax.toFixed(2)}`,
    )

    expect(multiMedian).toBeGreaterThan(0)
    expect(poissonMedian).toBeGreaterThan(0)
    expect(multiMax).toBeLessThan(150)
    expect(poissonMax).toBeLessThan(150)
  })
})
