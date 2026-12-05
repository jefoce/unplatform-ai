import { describe, expect, it } from 'vitest'

import { planTiles, type TileRect } from '@/core/tools/tiling/tile-plan'

function expectRect(actual: TileRect, expected: TileRect): void {
  expect({ x: actual.x, y: actual.y, width: actual.width, height: actual.height }).toEqual(expected)
}

describe('planTiles', () => {
  it('plans six tiles for 1024x768 at 4x', () => {
    const plan = planTiles({ width: 1024, height: 768, scale: 4 })

    expect(plan.tiles).toHaveLength(6)

    expect(
      plan.columns.map((span) => {
        return span.length
      }),
    ).toEqual([512, 512, 64])

    expect(
      plan.rows.map((span) => {
        return span.length
      }),
    ).toEqual([512, 288])
  })

  it('clips edge tiles to the image', () => {
    const plan = planTiles({ width: 1024, height: 768, scale: 2 })

    const lastColumn = plan.tiles.filter((tile) => {
      return tile.column === 2
    })

    const lastRow = plan.tiles.filter((tile) => {
      return tile.row === 1
    })

    for (const tile of lastColumn) {
      expectRect(tile.source, { x: 960, y: tile.source.y, width: 64, height: tile.source.height })
    }

    for (const tile of lastRow) {
      expect(tile.source.height).toBe(288)
    }
  })

  it('maps every source pixel to the same pixel times the scale', () => {
    const scale: 2 | 4 = 2
    const plan = planTiles({ width: 1024, height: 768, scale })

    for (const tile of plan.tiles) {
      expect(tile.dest).toEqual({
        x: tile.source.x * scale,
        y: tile.source.y * scale,
        width: tile.source.width * scale,
        height: tile.source.height * scale,
      })

      expect(tile.dest.x + tile.dest.width).toBeLessThanOrEqual(1024 * scale)
      expect(tile.dest.y + tile.dest.height).toBeLessThanOrEqual(768 * scale)
    }
  })
})

describe('planTiles coverage', () => {
  it('covers every source pixel at least once', () => {
    const width = 1024
    const height = 768
    const plan = planTiles({ width, height, scale: 4 })
    const coverage = new Uint8Array(width * height)

    for (const tile of plan.tiles) {
      for (let y = tile.source.y; y < tile.source.y + tile.source.height; y += 1) {
        for (let x = tile.source.x; x < tile.source.x + tile.source.width; x += 1) {
          coverage[y * width + x] = (coverage[y * width + x] ?? 0) + 1
        }
      }
    }

    expect(
      coverage.every((count) => {
        return count > 0
      }),
    ).toBe(true)
  })

  it('keeps a 32 px overlap between neighbours', () => {
    const plan = planTiles({ width: 1024, height: 768, scale: 2 })

    for (const span of [...plan.columns, ...plan.rows]) {
      expect(span.before).toBeLessThanOrEqual(32)
      expect(span.after).toBeLessThanOrEqual(32)
    }

    expect(plan.columns[1]?.before).toBe(32)
    expect(plan.rows[1]?.before).toBe(32)
  })

  it('keeps one tile for an image smaller than the tile', () => {
    const plan = planTiles({ width: 300, height: 200, scale: 2 })

    expect(plan.tiles).toHaveLength(1)
    expect(plan.tiles[0]?.source).toEqual({ x: 0, y: 0, width: 300, height: 200 })
    expect(plan.tiles[0]?.dest).toEqual({ x: 0, y: 0, width: 600, height: 400 })
  })

  it('uses a fixed model tile side when given', () => {
    const plan = planTiles({ width: 1024, height: 768, scale: 4, tileSize: 256 })

    for (const span of [...plan.columns, ...plan.rows]) {
      expect(span.length).toBeLessThanOrEqual(256)
    }

    expect(plan.columns[0]?.length).toBe(256)
    expect(plan.rows[0]?.length).toBe(256)
    expect(plan.tiles.length).toBeGreaterThan(6)
  })

  it('rejects an empty image', () => {
    expect(() => {
      return planTiles({ width: 0, height: 100, scale: 2 })
    }).toThrow(RangeError)

    expect(() => {
      return planTiles({ width: 100, height: 0, scale: 4 })
    }).toThrow(RangeError)
  })
})
