import fs from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  axisWeights,
  blendTiles,
  createBlendAccumulator,
  planTiles,
} from '../src/server/tools/onnx/tiling.mjs'

const upscaleSource = fs.readFileSync('src/server/tools/onnx/upscale-pixels.mjs', 'utf8')

function buildTiles() {
  const plan = planTiles({ width: 9, height: 7, scale: 2, tileSize: 4, overlap: 1 })

  const tiles = plan.tiles.map((tile) => {
    const column = plan.columns[tile.column]
    const row = plan.rows[tile.row]

    if (column === undefined || row === undefined) {
      throw new Error('Tile plan index out of range')
    }

    const data = new Uint8ClampedArray(tile.dest.width * tile.dest.height * 3)

    for (let index = 0; index < data.length; index += 1) {
      data[index] = (index * 7 + tile.dest.x + tile.dest.y) % 256
    }

    return {
      buffer: { width: tile.dest.width, height: tile.dest.height, channels: 3 as const, data },
      dest: tile.dest,
      weightsX: axisWeights(column, plan.scale),
      weightsY: axisWeights(row, plan.scale),
    }
  })

  return { plan, tiles }
}

describe('createBlendAccumulator', () => {
  it('matches one-shot blendTiles for the same tiles', () => {
    const { plan, tiles } = buildTiles()
    const width = plan.sourceWidth * plan.scale
    const height = plan.sourceHeight * plan.scale

    const batch = blendTiles({ width, height, channels: 3, tiles })
    const accumulator = createBlendAccumulator({ width, height, channels: 3 })

    for (const tile of tiles) {
      accumulator.add(tile)
    }

    const incremental = accumulator.finish()

    expect(incremental.width).toBe(batch.width)
    expect(incremental.height).toBe(batch.height)
    expect(incremental.channels).toBe(batch.channels)
    expect(Array.from(incremental.data)).toEqual(Array.from(batch.data))
  })

  it('rejects a tile that falls outside the output', () => {
    const accumulator = createBlendAccumulator({ width: 4, height: 4, channels: 3 })
    const [first] = buildTiles().tiles

    if (first === undefined) {
      throw new Error('The plan has no tile')
    }

    expect(() => {
      accumulator.add({ ...first, dest: { x: 3, y: 0, width: 4, height: 4 } })
    }).toThrow(RangeError)
  })
})

describe('upscale tile blending', () => {
  it('feeds each finished tile into the accumulator instead of holding them all', () => {
    expect(upscaleSource).toContain('createBlendAccumulator')
    expect(upscaleSource).not.toContain('const weighted = []')
    expect(upscaleSource).not.toContain('tiles: weighted')
  })
})
