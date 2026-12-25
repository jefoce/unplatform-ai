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
 * Bilinear sample of a square noise grid that wraps at its edges.
 * @param {Float32Array} noise
 * @param {number} side
 * @param {number} x
 * @param {number} y
 * @returns {number}
 */
function sampleWrapped(noise, side, x, y) {
  const left = Math.floor(x)
  const top = Math.floor(y)
  const mixX = x - left
  const mixY = y - top
  const right = (left + 1) % side
  const topRow = top * side
  const bottomRow = ((top + 1) % side) * side
  const upper = (noise[topRow + left] ?? 0) * (1 - mixX) + (noise[topRow + right] ?? 0) * mixX
  const lower = (noise[bottomRow + left] ?? 0) * (1 - mixX) + (noise[bottomRow + right] ?? 0) * mixX

  return upper * (1 - mixY) + lower * mixY
}

/**
 * Noise tile with grain cells of this size in pixels, scaled to a spread of 1.
 * @param {number} cell
 * @returns {Float32Array}
 */
export function grainTile(cell) {
  const side = Math.round(TILE_SIDE / Math.max(1, cell))
  const noise = gaussianNoise(side * side)

  if (side === TILE_SIDE) {
    return noise
  }

  const step = side / TILE_SIDE
  let power = 0

  const tile = Float32Array.from({ length: TILE_SIDE * TILE_SIDE }, (_, index) => {
    const x = (index % TILE_SIDE) * step
    const value = sampleWrapped(noise, side, x, Math.floor(index / TILE_SIDE) * step)

    power += value * value

    return value
  })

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
