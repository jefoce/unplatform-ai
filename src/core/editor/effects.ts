import { isNil } from 'lodash-es'

import { glide, swell } from './easing'

export const EFFECT_IDS = [
  'blur',
  'glow',
  'sharpen',
  'vignette',
  'grain',
  'rgb-split',
  'glitch',
  'vhs',
  'pixelate',
  'shake',
  'slow-zoom',
  'motion-blur',
  'edge-blur',
  'halation',
  'pulse',
  'strobe',
  'mirror',
  'bars',
] as const

export type EffectId = (typeof EFFECT_IDS)[number]

export const EFFECT_LABELS = {
  blur: 'Blur',
  glow: 'Glow',
  sharpen: 'Sharpen',
  vignette: 'Vignette',
  grain: 'Film grain',
  'rgb-split': 'RGB split',
  glitch: 'Glitch',
  vhs: 'VHS',
  pixelate: 'Pixelate',
  shake: 'Shake',
  'slow-zoom': 'Slow zoom',
  'motion-blur': 'Motion blur',
  'edge-blur': 'Edge blur',
  halation: 'Halation',
  pulse: 'Pulse',
  strobe: 'Strobe',
  mirror: 'Mirror',
  bars: 'Cinema bars',
} satisfies Record<EffectId, string>

/** Glitch bursts: a short burst at the start of every period. */
const GLITCH_PERIOD_SEC = 0.9
const GLITCH_BURST_SEC = 0.2

/** A pulse swells twice a second, 120 beats per minute, and takes longer to ease back. */
export const PULSE_PERIOD_SEC = 0.5
export const PULSE_RISE = 0.25

const STROBE_PERIOD_SEC = 0.25
const STROBE_ON_SEC = 0.14

/** Size of the sharp middle of an edge blur, as the angle of the vignette formula. */
export const EDGE_ANGLE = 1.25

/** Shake frequencies in radians per second. Unequal, so the path never looks like a circle. */
export const SHAKE_X_RATE = 31
export const SHAKE_Y_RATE = 23

interface EffectUse {
  id: EffectId

  /** Percent. */
  amount: number
}

/**
 * Effect strengths of one clip, as fractions of the picture, so a small preview
 * and a large export look the same. `blurSigma` is a share of the picture height.
 */
export interface EffectValues {
  blurSigma: number
  glowSigma: number
  glowMix: number
  sharpen: number

  /** Angle of the ffmpeg vignette, in radians. */
  vignetteAngle: number

  /** Noise range in 8-bit steps. */
  grain: number

  /** Red and blue shift, share of the picture width. */
  split: number
  glitchSplit: number
  scanlines: number

  /** Block edge, share of the picture height. */
  pixelBlock: number

  /** Shake distance, share of the picture width. */
  shake: number

  /** Extra zoom at the end of the clip. */
  slowZoom: number

  /** Sideways streak, share of the picture height. */
  motionSigma: number
  edgeSigma: number
  halation: number
  pulse: number
  strobe: number
  isMirrored: boolean

  /** Height of one black bar, share of the picture height. */
  bars: number
}

function amountOf(effects: readonly EffectUse[], id: EffectId): number {
  const effect = effects.find((entry) => {
    return entry.id === id
  })

  if (isNil(effect)) {
    return 0
  }

  return effect.amount / 100
}

export function effectValues(effects: readonly EffectUse[]): EffectValues {
  const vhs = amountOf(effects, 'vhs')
  const glow = amountOf(effects, 'glow')

  return {
    blurSigma: amountOf(effects, 'blur') * 0.03 + vhs * 0.0012,
    // Without a mix the size does not matter.
    glowSigma: 0.02,
    glowMix: glow * 0.8,
    sharpen: amountOf(effects, 'sharpen') * 1.5,
    vignetteAngle: amountOf(effects, 'vignette') * 1.1,
    grain: Math.round(amountOf(effects, 'grain') * 60 + vhs * 24),
    split: amountOf(effects, 'rgb-split') * 0.015 + vhs * 0.004,
    glitchSplit: amountOf(effects, 'glitch') * 0.03,
    scanlines: vhs * 0.35,
    pixelBlock: amountOf(effects, 'pixelate') * 0.06,
    shake: amountOf(effects, 'shake') * 0.012,
    slowZoom: amountOf(effects, 'slow-zoom') * 0.3,
    motionSigma: amountOf(effects, 'motion-blur') * 0.06,
    edgeSigma: amountOf(effects, 'edge-blur') * 0.03,
    halation: amountOf(effects, 'halation') * 0.9,
    pulse: amountOf(effects, 'pulse') * 0.2,
    strobe: amountOf(effects, 'strobe') * 0.8,
    isMirrored: amountOf(effects, 'mirror') > 0,
    bars: amountOf(effects, 'bars') * 0.16,
  }
}

/** One value of an effect at full strength. Values grow evenly with the amount. */
export function effectShare(id: EffectId, key: Exclude<keyof EffectValues, 'isMirrored'>): number {
  return effectValues([{ id, amount: 100 }])[key]
}

/** Strength of the glitch at one moment, 0 to 1. */
export function glitchLevel(clipSec: number): number {
  return swell((clipSec % GLITCH_PERIOD_SEC) / GLITCH_BURST_SEC)
}

export function pulseZoom(pulse: number, clipSec: number): number {
  const share = (clipSec % PULSE_PERIOD_SEC) / PULSE_PERIOD_SEC

  if (share < PULSE_RISE) {
    return 1 + pulse * glide(share / PULSE_RISE)
  }

  return 1 + pulse * (1 - glide((share - PULSE_RISE) / (1 - PULSE_RISE)))
}

/** Strength of the light at one moment, 0 to 1. */
export function strobeLevel(clipSec: number): number {
  return swell((clipSec % STROBE_PERIOD_SEC) / STROBE_ON_SEC)
}

/** Zoom of a slow zoom at one place of the clip, 0 to 1. */
export function slowZoom(amount: number, progress: number): number {
  return 1 + amount * glide(progress)
}

/** Extra zoom for every unit of shake. */
export const SHAKE_ROOM = 2.5

/** Zoom that hides the edges while the picture shakes. */
export function shakeZoom(shake: number): number {
  return 1 + shake * SHAKE_ROOM
}
