// @ts-check

/** Side of the noise tile. A power of two, so wrapping is a bit mask. */
export const TILE_SIDE = 512

const SEED = 0x9e3779b9

/**
 * Seeded random numbers from 0 to 1, the same on every computer.
 * @returns {() => number}
 */
function randomSource() {
  let state = SEED

  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)

    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296
  }
}

/**
 * @param {number} count
 * @returns {Float32Array}
 */
function gaussianNoise(count) {
  const next = randomSource()

  return Float32Array.from({ length: count }, () => {
    const size = Math.sqrt(-2 * Math.log(next() + 1e-9))

    return size * Math.cos(2 * Math.PI * next())
  })
}

/**
 * One soft pass along rows or columns of the square tile, wrapping at its edges.
 * @param {Float32Array} tile
 * @param {readonly number[]} weights
 * @param {{ along: number, across: number }} step
 * @returns {Float32Array}
 */
function softenTile(tile, weights, step) {
  const wrap = TILE_SIDE - 1

  return tile.map((_, index) => {
    const across = Math.floor(index / TILE_SIDE)
    const along = index & wrap
    const line = step.along === 1 ? across : along
    const spot = step.along === 1 ? along : across
    let sum = 0

    for (let offset = 1 - weights.length; offset < weights.length; offset += 1) {
      const at = (spot + offset) & wrap

      sum += (tile[line * step.across + at * step.along] ?? 0) * (weights[Math.abs(offset)] ?? 0)
    }

    return sum
  })
}

/**
 * Noise tile with soft, round grains of about this size in pixels, scaled to a spread of 1.
 * @param {number} cell
 * @returns {Float32Array}
 */
export function grainTile(cell) {
  const noise = gaussianNoise(TILE_SIDE * TILE_SIDE)
  const sigma = Math.max(0.3, cell * 0.42)

  const weights = Array.from({ length: Math.ceil(sigma * 3) + 1 }, (_, index) => {
    return Math.exp(-(index * index) / (2 * sigma * sigma))
  })

  const rows = softenTile(noise, weights, { along: 1, across: TILE_SIDE })
  const tile = softenTile(rows, weights, { along: TILE_SIDE, across: 1 })
  let power = 0

  for (const value of tile) {
    power += value * value
  }

  const scale = 1 / Math.sqrt(power / tile.length)

  return tile.map((value) => value * scale)
}

/**
 * Where a frame reads the tile. The same frame always gets the same grain.
 * @param {number} frame
 * @returns {{ x: number, y: number }}
 */
export function grainOffset(frame) {
  const mixed = Math.imul(frame + 1, 0x9e3779b1) >>> 0

  return { x: mixed & (TILE_SIDE - 1), y: (mixed >>> 9) & (TILE_SIDE - 1) }
}
