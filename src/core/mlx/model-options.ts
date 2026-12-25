import { isNil } from 'lodash-es'

import { IMAGE_PRESETS, type MlxModelPreset, VIDEO_PRESETS } from './model-presets'
import { type MlxRunSettings, NO_SETTINGS } from './run-settings'

/** Preset of an original model. Null for one without a runner. */
export function modelPresetOf(base: string): MlxModelPreset | null {
  const key = base.toLowerCase()

  return IMAGE_PRESETS[key] ?? VIDEO_PRESETS[key] ?? null
}

export function isRunnableBase(base: string): boolean {
  return !isNil(modelPresetOf(base))
}

/** Cap for a model whose maker gives none. Large sizes may look bad, and the window says so. */
const UNKNOWN_MAX_PIXELS = 2048 * 2048

/** An enlarged image is the largest one the model draws, at twice the sides. */
const ENLARGE_FACTOR = 4

/** Most pixels in a user's own size. */
export function pixelLimitOf(preset: MlxModelPreset): number {
  const own = preset.maxPixels ?? UNKNOWN_MAX_PIXELS

  if (preset.canEnlarge) {
    return own * ENLARGE_FACTOR
  }

  return own
}

/** True when the model cannot draw this size itself, so the runner enlarges a smaller image. */
export function isEnlargedSize(base: string, pixels: number): boolean {
  const preset = modelPresetOf(base)

  return preset?.canEnlarge === true && pixels > (preset.maxPixels ?? pixels)
}

/** First named original model that has a runner. */
export function runnableBase(names: readonly string[]): string | null {
  return (
    names.find((name) => {
      return isRunnableBase(name)
    }) ?? null
  )
}

/** Anima's three versions share one repo and one tag. The standard settings are for its Turbo. */
const SLOW_ANIMA = /anima-?(?:base|aesthetic)/i

/**
 * Settings a new model starts with. 30 steps and guidance 4 are the mflux 0.25.0 defaults for
 * Anima Base and Aesthetic. A speed LoRA still wins over them.
 */
export function firstSettingsOf(repoId: string, base: string): MlxRunSettings {
  if (base.toLowerCase() !== 'circlestone-labs/anima' || !SLOW_ANIMA.test(repoId)) {
    return NO_SETTINGS
  }

  return { ...NO_SETTINGS, steps: 30, guidance: 4 }
}
