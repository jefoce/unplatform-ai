// @ts-check
import { gradePoint } from './point.mjs'

/**
 * @typedef {import('./settings.mjs').GradeSettings} GradeSettings
 */

/** Points per axis. The table is the definition of a grade, so this number is fixed. */
const TABLE_SIDE = 33

const LAST = TABLE_SIDE - 1
const RED_STEP = 3
const GREEN_STEP = TABLE_SIDE * RED_STEP
const BLUE_STEP = TABLE_SIDE * GREEN_STEP

/**
 * Samples steps 1 to 7 on a 33 point grid over sRGB.
 * @param {GradeSettings} settings
 * @returns {Float32Array}
 */
export function buildTable(settings) {
  const table = new Float32Array(TABLE_SIDE ** 3 * 3)

  for (let index = 0; index < table.length; index += 3) {
    const cell = index / 3
    const red = cell % TABLE_SIDE
    const green = Math.floor(cell / TABLE_SIDE) % TABLE_SIDE
    const blue = Math.floor(cell / (TABLE_SIDE * TABLE_SIDE))

    table.set(gradePoint([red / LAST, green / LAST, blue / LAST], settings), index)
  }

  return table
}

/**
 * Grid cell below one scaled value. The last cell also covers the top edge.
 * @param {number} value
 * @returns {number}
 */
function cellOf(value) {
  const cell = value | 0

  return cell === LAST ? LAST - 1 : cell
}

/**
 * Reads the table with tetrahedral interpolation into 0 to 1 floats.
 * The walk goes along the largest fraction first and the smallest last.
 * @param {Float32Array} table
 * @param {Uint8Array | Uint8ClampedArray} source
 * @param {Float32Array} graded
 * @param {number} channels
 * @returns {void}
 */
export function applyTable(table, source, graded, channels) {
  const scale = LAST / 255

  for (let from = 0, to = 0; to < graded.length; from += channels, to += 3) {
    const red = (source[from] ?? 0) * scale
    const green = (source[from + 1] ?? 0) * scale
    const blue = (source[from + 2] ?? 0) * scale
    const redCell = cellOf(red)
    const greenCell = cellOf(green)
    const blueCell = cellOf(blue)
    const x = red - redCell
    const y = green - greenCell
    const z = blue - blueCell
    const high = Math.max(x, y, z)
    const low = Math.min(x, y, z)
    const middle = x + y + z - high - low
    const start = blueCell * BLUE_STEP + greenCell * GREEN_STEP + redCell * RED_STEP
    const end = start + BLUE_STEP + GREEN_STEP + RED_STEP
    const first = start + axisStep(high, x, y)
    const second = end - axisStep(low, x, y)
    const k0 = 1 - high
    const k1 = high - middle
    const k2 = middle - low

    for (let channel = 0; channel < 3; channel += 1) {
      const value =
        (table[start + channel] ?? 0) * k0 +
        (table[first + channel] ?? 0) * k1 +
        (table[second + channel] ?? 0) * k2 +
        (table[end + channel] ?? 0) * low

      graded[to + channel] = Math.max(0, Math.min(1, value))
    }
  }
}

/**
 * Table step along the axis that holds one of the sorted fractions.
 * Equal fractions weigh zero between them, so either axis is right.
 * @param {number} fraction
 * @param {number} x
 * @param {number} y
 * @returns {number}
 */
function axisStep(fraction, x, y) {
  if (fraction === x) {
    return RED_STEP
  }

  return fraction === y ? GREEN_STEP : BLUE_STEP
}
