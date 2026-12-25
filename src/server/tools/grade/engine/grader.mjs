// @ts-check
import { applyGrain, applyVignette, writePixels } from './finish.mjs'
import { grainTile } from './grain.mjs'
import { applyGlow, applySoften } from './light.mjs'
import { tableKey } from './settings.mjs'
import { applyTable, buildTable } from './table.mjs'

/**
 * @typedef {import('./settings.mjs').GradeSettings} GradeSettings
 * @typedef {Uint8Array | Uint8ClampedArray} Pixels
 */

/**
 * @typedef {object} RenderParams
 * @property {Pixels} source
 * @property {Uint8Array} out May be the source buffer.
 * @property {GradeSettings} settings
 * @property {number} frame
 */

/**
 * Grades pictures of one size. Keeps the colour table and the noise tile between
 * calls, so a slider only pays for what it changes.
 * @param {{ width: number, height: number, channels: 3 | 4 }} picture
 * @returns {{ render: (params: RenderParams) => void }}
 */
export function createGrader(picture) {
  const { width, height, channels } = picture
  const size = { width, height }
  const graded = new Float32Array(width * height * 3)
  /** @type {Float32Array} */
  let table = new Float32Array(0)
  let key = ''

  /** @type {Float32Array} */
  let tile = new Float32Array(0)
  let tileCell = 0

  /**
   * @param {GradeSettings} settings
   * @returns {void}
   */
  function refresh(settings) {
    const nextKey = tableKey(settings)

    if (nextKey !== key) {
      table = buildTable(settings)
      key = nextKey
    }

    const cell = Math.max(1, (settings.grainSize * Math.min(width, height)) / 1080)

    if (settings.grain > 0 && cell !== tileCell) {
      tile = grainTile(cell)
      tileCell = cell
    }
  }

  return {
    render(params) {
      const { source, out, settings, frame } = params

      refresh(settings)
      applyTable(table, source, graded, channels)

      if (settings.halation > 0 || settings.bloom > 0) {
        applyGlow(graded, size, settings)
      }

      if (settings.soften > 0) {
        applySoften(graded, size, settings)
      }

      if (settings.vignette !== 0) {
        applyVignette(graded, size, settings.vignette)
      }

      if (settings.grain > 0) {
        applyGrain(graded, size, { tile, amount: settings.grain, frame })
      }

      writePixels(source, graded, out, { channels, strength: settings.strength })
    },
  }
}
