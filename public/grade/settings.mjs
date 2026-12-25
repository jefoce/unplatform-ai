// @ts-check

/**
 * Mean and spread per OKLab channel for a source picture and its reference.
 * @typedef {object} MatchStats
 * @property {readonly number[]} sourceMean
 * @property {readonly number[]} sourceSpread
 * @property {readonly number[]} referenceMean
 * @property {readonly number[]} referenceSpread
 */

/**
 * Values the engine renders. Sliders run -100 to 100 or 0 to 100, exposure is in stops.
 * @typedef {object} GradeSettings
 * @property {number} strength
 * @property {number} match
 * @property {MatchStats | null} matchStats
 * @property {number} exposure
 * @property {number} contrast
 * @property {number} highlights
 * @property {number} shadows
 * @property {number} warmth
 * @property {number} tint
 * @property {number} saturation
 * @property {number} vibrance
 * @property {number} splitAmount
 * @property {number} splitShadowHue
 * @property {number} splitHighlightHue
 * @property {number} fade
 * @property {number} halation
 * @property {number} bloom
 * @property {number} grain
 * @property {number} grainSize Grain cell in pixels on a 1080 px short side.
 * @property {number} vignette
 * @property {number} soften
 * @property {number} grainColor
 * @property {number} dust
 * @property {number} weave
 * @property {number} flicker
 * @property {number} distortion
 * @property {number} aberration
 * @property {number} edgeBlur
 */

/** @type {Readonly<GradeSettings>} */
export const NEUTRAL_GRADE = Object.freeze({
  strength: 100,
  match: 0,
  matchStats: null,
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  warmth: 0,
  tint: 0,
  saturation: 0,
  vibrance: 0,
  splitAmount: 0,
  splitShadowHue: 230,
  splitHighlightHue: 70,
  fade: 0,
  halation: 0,
  bloom: 0,
  grain: 0,
  grainSize: 1.9,
  vignette: 0,
  soften: 0,
  grainColor: 0,
  dust: 0,
  weave: 0,
  flicker: 0,
  distortion: 0,
  aberration: 0,
  edgeBlur: 0,
})

/**
 * Settings that change the colour table. The other ones only change the picture steps.
 * @param {GradeSettings} settings
 * @returns {string}
 */
export function tableKey(settings) {
  return JSON.stringify([
    settings.match,
    settings.matchStats,
    settings.exposure,
    settings.contrast,
    settings.highlights,
    settings.shadows,
    settings.warmth,
    settings.tint,
    settings.saturation,
    settings.vibrance,
    settings.splitAmount,
    settings.splitShadowHue,
    settings.splitHighlightHue,
    settings.fade,
  ])
}
