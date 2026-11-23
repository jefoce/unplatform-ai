'use client'

import { currentImagePreset, imageMaskRefMax } from './preset'
import { useImageGeneratorStore } from './store'

/**
 * Active extra refs against the model cap, which drops by one for guide models.
 */
export function ImageMaskRefCount() {
  const presetId = useImageGeneratorStore((state) => {
    return state.presetId
  })

  const count = useImageGeneratorStore((state) => {
    return state.maskRefIds.length
  })

  const max = imageMaskRefMax(currentImagePreset(presetId))

  return (
    <span data-mask-ref-count className="text-xxs font-semibold text-fg/80">
      {`Refs ${String(count)}/${String(max)}`}
    </span>
  )
}
