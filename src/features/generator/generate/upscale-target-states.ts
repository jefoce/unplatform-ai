import { isNil } from 'lodash-es'

import { type UpscaleTargetState, upscaleTargetState } from '@/core/edits/tool-availability'
import type { PixelSize } from '@/core/media/geometry'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'

export const UPSCALE_VALUES = ['2', '4'] as const
export const UPSCALE_LABELS = { '2': '2x', '4': '4x' } as const

function upscaleScaleForValue(value: string): UpscaleScale {
  if (value === '4') {
    return 4
  }

  return 2
}

/**
 * Target state for the image prompt bar, blocked while the source is unknown.
 */
export function upscaleTargetsFor(size: PixelSize | null): UpscaleTargetState[] {
  return UPSCALE_VALUES.map((value) => {
    const scale = upscaleScaleForValue(value)

    if (isNil(size)) {
      return { scale, enabled: true, reason: null }
    }

    return upscaleTargetState({ size, scale, media: 'image' })
  })
}

export function upscaleTargetOf(
  targets: readonly UpscaleTargetState[],
  value: string,
): UpscaleTargetState | null {
  return (
    targets.find((target) => {
      return String(target.scale) === value
    }) ?? null
  )
}
