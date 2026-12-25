import { describe, expect, it } from 'vitest'

import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'
import {
  planTiles,
  type TilePlan,
  type TileSpan,
  type UpscaleScale,
} from '@/core/tools/tiling/tile-plan'
import { axisWeights, blendTiles, type WeightedTile } from '@/server/tools/onnx/tiling.mjs'

interface WeightedTilesParams {
  plan: TilePlan
  scale: UpscaleScale
  makeTile: (index: number) => PixelBuffer
}

interface FillTileParams {
  width: number
  height: number
  channels: 3 | 4
  pixel: readonly number[]
}

function maxAxisDeviation(spans: TileSpan[], scale: UpscaleScale, length: number): number {
  const totals = new Float64Array(length * scale)

  for (const span of spans) {
    const weights = axisWeights(span, scale)
    const offset = span.start * scale

    for (const [index, weight] of weights.entries()) {
      totals[offset + index] = (totals[offset + index] ?? 0) + (weight ?? 0)
    }
  }

  let max = 0

  for (const value of totals) {
    max = Math.max(max, Math.abs(value - 1))
  }

  return max
}

function fillTile(params: FillTileParams): PixelBuffer {
  const { width, height, channels, pixel } = params
  const data = new Uint8ClampedArray(width * height * channels)

  for (let index = 0; index < width * height; index += 1) {
    for (let channel = 0; channel < channels; channel += 1) {
      data[index * channels + channel] = pixel[channel] ?? 0
    }
  }

  return { width, height, channels, data }
}

function weightedTiles(params: WeightedTilesParams): WeightedTile[] {
  const { plan, scale, makeTile } = params

  return plan.tiles.map((tile, index) => {
    const column = plan.columns[tile.column]
    const row = plan.rows[tile.row]

    if (column === undefined || row === undefined) {
      throw new Error('Tile has no axis span')
    }

    return {
      buffer: makeTile(index),
      dest: tile.dest,
      weightsX: axisWeights(column, scale),
      weightsY: axisWeights(row, scale),
    }
  })
}

function weightAt(tile: WeightedTile, x: number, y: number): number {
  const localX = x - tile.dest.x
  const localY = y - tile.dest.y

  return (tile.weightsX[localX] ?? 0) * (tile.weightsY[localY] ?? 0)
}

describe('seam weights', () => {
  it('sums to 1 across every seam', () => {
    const plan = planTiles({ width: 1024, height: 768, scale: 4 })
    const deviationX = maxAxisDeviation(plan.columns, 4, plan.sourceWidth)
    const deviationY = maxAxisDeviation(plan.rows, 4, plan.sourceHeight)
    const measured = Math.max(deviationX, deviationY)

    console.log('max seam weight deviation', measured)
    expect(measured).toBeLessThan(1e-6)
  })

  it('sums to 1 at a corner covered by four tiles', () => {
    const scale: UpscaleScale = 4
    const plan = planTiles({ width: 1024, height: 768, scale })

    const tiles = weightedTiles({
      plan,
      scale,
      makeTile: () => {
        return fillTile({ width: 1, height: 1, channels: 3, pixel: [1, 2, 3] })
      },
    })

    const covering = tiles.filter((tile) => {
      const x = 500 * scale
      const y = 500 * scale

      return (
        tile.dest.x <= x &&
        tile.dest.x + tile.dest.width > x &&
        tile.dest.y <= y &&
        tile.dest.y + tile.dest.height > y
      )
    })

    const sum = covering.reduce((total, tile) => {
      return total + weightAt(tile, 500 * scale, 500 * scale)
    }, 0)

    expect(covering).toHaveLength(4)
    expect(sum).toBeCloseTo(1, 6)

    for (const tile of covering) {
      expect(weightAt(tile, 500 * scale, 500 * scale)).toBeGreaterThan(0)
    }
  })

  it('keeps full weight at the image border', () => {
    const scale: UpscaleScale = 2
    const plan = planTiles({ width: 600, height: 300, scale })
    const first = plan.columns[0]
    const last = plan.columns.at(-1)

    if (first === undefined || last === undefined) {
      throw new Error('Missing columns')
    }

    expect(axisWeights(first, scale)[0]).toBe(1)
    expect(axisWeights(last, scale).at(-1)).toBe(1)
  })
})

describe('blendTiles', () => {
  it('keeps one colour across the seam when every tile has it', () => {
    const scale: UpscaleScale = 2
    const plan = planTiles({ width: 600, height: 300, scale })

    const tiles = weightedTiles({
      plan,
      scale,
      makeTile: (index) => {
        const tile = plan.tiles[index]

        return fillTile({
          width: (tile?.source.width ?? 1) * scale,
          height: (tile?.source.height ?? 1) * scale,
          channels: 4,
          pixel: [10, 20, 30, 200],
        })
      },
    })

    const blended = blendTiles({ width: 1200, height: 600, channels: 4, tiles })

    const points: Array<[number, number]> = [
      [0, 0],
      [500, 250],
      [992, 300],
      [1199, 599],
    ]

    for (const [x, y] of points) {
      const offset = (y * blended.width + x) * 4

      expect(blended.data[offset]).toBe(10)
      expect(blended.data[offset + 1]).toBe(20)
      expect(blended.data[offset + 2]).toBe(30)
      expect(blended.data[offset + 3]).toBe(200)
    }
  })

  it('mixes two colours halfway through the overlap', () => {
    const scale: UpscaleScale = 2
    const plan = planTiles({ width: 600, height: 300, scale })

    const tiles = weightedTiles({
      plan,
      scale,
      makeTile: (index) => {
        const tile = plan.tiles[index]
        const pixel: readonly number[] = index === 0 ? [255, 0, 0, 255] : [0, 0, 255, 255]

        return fillTile({
          width: (tile?.source.width ?? 1) * scale,
          height: (tile?.source.height ?? 1) * scale,
          channels: 4,
          pixel,
        })
      },
    })

    const blended = blendTiles({ width: 1200, height: 600, channels: 4, tiles })
    const offset = (300 * blended.width + 992) * 4

    expect(blended.data[offset]).toBe(128)
    expect(blended.data[offset + 2]).toBe(128)
    expect(blended.data[offset + 3]).toBe(255)
  })
})
