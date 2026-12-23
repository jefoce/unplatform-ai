import { mapValues } from 'lodash-es'

import type { UpaiSizeMap } from '../protocol/upai'
import type { MlxModelPreset } from './model-presets'

/** Width and height per aspect, multiples of 32 near one megapixel. */
export const ASPECTS_1K = {
  '1:1': '1024x1024',
  '16:9': '1344x768',
  '9:16': '768x1344',
  '4:3': '1152x864',
  '3:4': '864x1152',
  '3:2': '1216x832',
  '2:3': '832x1216',
} as const

const BASE_SIDE = 1024
const STEP = 32

const ENLARGED_LABEL = '4K enlarged'

/** Square side per tier. A model gets every tier up to its own maximum. */
const TIERS = [
  { label: '512p', side: 512 },
  { label: '1K', side: 1024 },
  { label: '2K', side: 2048 },
  { label: '4K', side: 4096 },
] as const

/** Multiples of 64: the first pass of the video pipeline runs at half size. */
export const VIDEO_ASPECTS = { '16:9': '832x448', '9:16': '448x832', '1:1': '640x640' } as const

const VIDEO_SIZES: UpaiSizeMap = {
  '480p': { ...VIDEO_ASPECTS },
  '720p': { '16:9': '1280x704', '9:16': '704x1280', '1:1': '960x960' },
  '1080p': { '16:9': '1920x1088', '9:16': '1088x1920', '1:1': '1408x1408' },
}

export const MLX_VIDEO_SECONDS = { min: 2, max: 10, default: 5, step: 1 }

/** Standard sizes of a model, up to what its maker documents. */
export function sizeTableOf(preset: MlxModelPreset): UpaiSizeMap {
  if (preset.kind === 'video') {
    return { ...VIDEO_SIZES }
  }

  // Without a documented maximum only the size every image model is made for is safe to offer.
  const maxSide = Math.floor(Math.sqrt(preset.maxPixels ?? BASE_SIDE * BASE_SIDE))
  const table: UpaiSizeMap = {}
  let topSide = 0

  for (const { label, side } of TIERS) {
    if (side <= maxSide) {
      table[label] = scaledSizes(side, preset.maxSide)
      topSide = side
    }
  }

  // A maximum between two tiers gets its own, such as 1.5K.
  if (maxSide >= topSide + STEP * 4) {
    table[`${(maxSide / BASE_SIDE).toFixed(1)}K`] = scaledSizes(maxSide, preset.maxSide)
  }

  if (preset.canEnlarge) {
    table[ENLARGED_LABEL] = scaledSizes(4 * BASE_SIDE, preset.maxSide)
  }

  return table
}

/** Rounded down, so a size never passes the maximum. A shape longer than allowed gets smaller. */
function scaledSizes(side: number, longest: number): Record<string, string> {
  return mapValues(ASPECTS_1K, (size) => {
    const sides = size.split('x').map(Number)
    const factor = Math.min(side / BASE_SIDE, longest / Math.max(...sides))

    return sides
      .map((value) => {
        return String(Math.floor((value * factor) / STEP) * STEP)
      })
      .join('x')
  })
}

/** True for a duration the model declares. */
export function isMlxDuration(seconds: number): boolean {
  const { min, max } = MLX_VIDEO_SECONDS

  return Number.isInteger(seconds) && seconds >= min && seconds <= max
}
