// @ts-check
import { applyDust, flickerGain, weaveShift } from './film.mjs'
import { applyFlicker, applyGrain, applyVignette, mixStrength, writePixels } from './finish.mjs'
import { grainTile } from './grain.mjs'
import { bendPicture } from './lens.mjs'
import { applyBlur, applyGlow } from './light.mjs'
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

  /** @type {Uint8Array} */
  let bent = new Uint8Array(0)

  /**
   * The picture after the lens and the film gate moved it, or the source itself.
   * @param {Pixels} source
   * @param {GradeSettings} settings
   * @param {number} frame
   * @returns {Pixels}
   */
  function placed(source, settings, frame) {
    const { distortion, aberration, weave } = settings

    if (distortion === 0 && aberration === 0 && weave === 0) {
      return source
    }

    if (bent.length === 0) {
      bent = new Uint8Array(source.length)
    }

    const shift = weaveShift({ frame, short: Math.min(width, height), weave })

    bendPicture(source, bent, picture, { distortion, aberration, ...shift })

    return bent
  }

  return {
    render(params) {
      const { source, out, settings, frame } = params

      refresh(settings)
      const base = placed(source, settings, frame)

      applyTable(table, base, graded, channels)

      if (settings.strength < 100) {
        mixStrength(base, graded, { channels, strength: settings.strength })
      }

      if (settings.soften > 0 || settings.edgeBlur > 0) {
        applyBlur(graded, size, settings)
      }

      if (settings.halation > 0 || settings.bloom > 0) {
        applyGlow(graded, size, settings)
      }

      if (settings.vignette !== 0) {
        applyVignette(graded, size, settings.vignette)
      }

      if (settings.flicker > 0) {
        applyFlicker(graded, flickerGain(frame, settings.flicker))
      }

      if (settings.grain > 0) {
        applyGrain(graded, size, {
          tile,
          amount: settings.grain,
          color: settings.grainColor,
          frame,
        })
      }

      if (settings.dust > 0) {
        applyDust(graded, size, { dust: settings.dust, frame })
      }

      writePixels(base, graded, out, channels)
    },
  }
}
