import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { planTiles as planCoreTiles } from '@/core/tools/tiling/tile-plan'
import { axisWeights, blendTiles, planTiles } from '@/server/tools/onnx/tiling.mjs'
import { warpSimilarity } from '@/server/tools/restore/face-geometry.mjs'

/** Same numbers on every run and platform. */
function createRandom(seed: number): () => number {
  let state = seed

  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648

    return state / 2_147_483_648
  }
}

function randomBytes(random: () => number, length: number): Uint8ClampedArray {
  return Uint8ClampedArray.from({ length }, () => {
    return Math.floor(random() * 256)
  })
}

function sha(data: Uint8ClampedArray): string {
  return createHash('sha256').update(data).digest('hex').slice(0, 16)
}

const WARPS = [
  { name: 'enlarge over the border', a: 0.4, b: 0.1, tx: -3, ty: 2, hash: '6c266dd65682f54a' },
  { name: 'shrink with a wide footprint', a: 2.5, b: -0.5, tx: 4, ty: 9, hash: 'f957012d1e5742e1' },
  { name: 'zero scale', a: 0, b: 0, tx: 5, ty: 5, hash: '4d1035cbf5be7722' },
  { name: 'fully outside', a: 1, b: 0, tx: 500, ty: 0, hash: '56a43ef88ddfcd0f' },
]

const BLENDS = [
  { scale: 1, channels: 3, hash: '34465da32d1ac436' },
  { scale: 2, channels: 4, hash: '8af621fbc66aa991' },
  { scale: 4, channels: 3, hash: '0b261abe58ce90a5' },
] as const

// The hashes were taken from the former TypeScript copies before they were removed.
describe('shared engine math', () => {
  it.each(WARPS)('warps the same pixels: $name', ({ a, b, tx, ty, hash }) => {
    const data = randomBytes(createRandom(7), 48 * 32 * 4)

    const warped = warpSimilarity({
      image: { width: 48, height: 32, data },
      width: 40,
      height: 40,
      transform: { a, b, tx, ty },
    })

    expect(sha(warped.data)).toBe(hash)
  })

  it.each(BLENDS)('blends the same pixels at $scale x', ({ scale, channels, hash }) => {
    const random = createRandom(11)
    const plan = planTiles({ width: 53, height: 37, scale, tileSize: 20, overlap: 6 })

    const tiles = plan.tiles.map((tile) => {
      const column = plan.columns[tile.column]
      const row = plan.rows[tile.row]

      if (column === undefined || row === undefined) {
        throw new Error('Tile has no axis span')
      }

      const { width, height } = tile.dest

      return {
        dest: tile.dest,
        weightsX: axisWeights(column, scale),
        weightsY: axisWeights(row, scale),
        buffer: { width, height, channels, data: randomBytes(random, width * height * channels) },
      }
    })

    const blended = blendTiles({ width: 53 * scale, height: 37 * scale, channels, tiles })

    expect(sha(blended.data)).toBe(hash)
  })

  it('plans the same tiles in core and in the engine', () => {
    for (const [width, height, overlap] of [
      [1, 1, 0],
      [20, 20, 6],
      [53, 37, 6],
      [500, 21, 0],
    ] as const) {
      const params = { width, height, scale: 2 as const, tileSize: 20, overlap }

      expect(planTiles(params)).toEqual(planCoreTiles(params))
    }
  })
})
