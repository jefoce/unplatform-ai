// @ts-check

/** @typedef {{ width: number, height: number }} Size */

/**
 * Random numbers that belong to one frame, so a frame looks the same in every render.
 * @param {number} frame
 * @param {number} salt
 * @returns {() => number}
 */
function frameRandom(frame, salt) {
  let state = Math.imul(frame + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b)

  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)

    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296
  }
}

/**
 * Smooth noise from -1 to 1 that changes a little from frame to frame.
 * @param {number} frame
 * @param {number} pace Frames between two random points.
 * @param {number} salt
 * @returns {number}
 */
function drift(frame, pace, salt) {
  const spot = frame / pace
  const from = Math.floor(spot)
  const mix = spot - from
  const smooth = mix * mix * (3 - 2 * mix)
  const start = frameRandom(from, salt)() * 2 - 1
  const end = frameRandom(from + 1, salt)() * 2 - 1

  return start + (end - start) * smooth
}

/**
 * How far the frame sits off its place in the gate, in pixels.
 * @param {{ frame: number, short: number, weave: number }} gate `short` is the short side.
 * @returns {{ shiftX: number, shiftY: number }}
 */
export function weaveShift(gate) {
  const { frame, short, weave } = gate
  const reach = (0.006 * short * weave) / 100

  return { shiftX: drift(frame, 5, 1) * reach * 0.6, shiftY: drift(frame, 3, 2) * reach }
}

/**
 * @param {number} frame
 * @param {number} flicker
 * @returns {number}
 */
export function flickerGain(frame, flicker) {
  return 1 + (drift(frame, 2, 3) * 0.12 * flicker) / 100
}

/**
 * One soft round spot. A hair is a row of them.
 * @typedef {{ x: number, y: number, radius: number, light: number }} Spot
 */

/** Most marks of one frame at slider 100, before the frame's own luck. */
const MARKS_MAX = 26
const HAIR_SHARE = 0.1

/**
 * How much of the picture a spot covers in its middle.
 * @public
 */
export const SPOT_COVER = 0.6

/**
 * @param {() => number} next
 * @param {Size} size
 * @returns {Spot[]}
 */
function speck(next, size) {
  const unit = Math.min(size.width, size.height) / 1080

  return [
    {
      x: next() * size.width,
      y: next() * size.height,
      radius: (0.7 + next() ** 3 * 3) * unit,
      light: next() < 0.65 ? 0.92 : 0.04,
    },
  ]
}

/**
 * @param {() => number} next
 * @param {Size} size
 * @returns {Spot[]}
 */
function hair(next, size) {
  const unit = Math.min(size.width, size.height) / 1080
  const radius = (0.6 + next() * 0.4) * unit
  const step = Math.max(0.6, radius)
  const length = (14 + next() * 40) * unit
  const light = next() < 0.5 ? 0.8 : 0.08
  const curl = ((next() - 0.5) * 0.12) / unit
  let x = next() * size.width
  let y = next() * size.height
  let turn = next() * Math.PI * 2

  return Array.from({ length: Math.ceil(length / step) }, () => {
    x += Math.cos(turn) * step
    y += Math.sin(turn) * step
    turn += curl * step

    return { x, y, radius, light }
  })
}

/**
 * Specks and short hairs of one frame. Most are tiny, a hair is rare.
 * @param {{ frame: number, size: Size, dust: number }} film
 * @returns {Spot[]}
 * @public
 */
export function dustSpots(film) {
  const { frame, size, dust } = film
  const next = frameRandom(frame, 4)
  const count = Math.round((dust / 100) * MARKS_MAX * (0.4 + next()))

  return Array.from({ length: count }, () => {
    return next() < HAIR_SHARE ? hair(next, size) : speck(next, size)
  }).flat()
}

/**
 * Mixes one spot in by how much of a pixel it covers.
 * @param {Float32Array} graded
 * @param {Size} size
 * @param {Spot} spot
 * @returns {void}
 */
function stamp(graded, size, spot) {
  const reach = Math.ceil(spot.radius + 1)
  const left = Math.max(0, Math.floor(spot.x) - reach)
  const right = Math.min(size.width - 1, Math.ceil(spot.x) + reach)
  const top = Math.max(0, Math.floor(spot.y) - reach)
  const bottom = Math.min(size.height - 1, Math.ceil(spot.y) + reach)

  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const away = Math.hypot(x + 0.5 - spot.x, y + 0.5 - spot.y)
      const cover = Math.min(1, Math.max(0, spot.radius + 0.5 - away)) * SPOT_COVER

      for (let index = (y * size.width + x) * 3, end = index + 3; index < end; index += 1) {
        const value = graded[index] ?? 0

        graded[index] = value + (spot.light - value) * cover
      }
    }
  }
}

/**
 * @param {Float32Array} graded
 * @param {Size} size
 * @param {{ dust: number, frame: number }} film
 * @returns {void}
 */
export function applyDust(graded, size, film) {
  for (const spot of dustSpots({ ...film, size })) {
    stamp(graded, size, spot)
  }
}
