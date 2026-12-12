'use client'

import { imageMaskRefMax } from '@/core/mask/images'

import { maskRefIdsOf } from './mask-doc'
import { currentImagePreset } from './preset'
import { useImageGeneratorStore } from './store'

/**
 * Active extra refs against the model cap, which drops by one for guide models.
 */
export function ImageMaskRefCount() {
  const presetId = useImageGeneratorStore((state) => {
    return state.presetId
  })

  const doc = useImageGeneratorStore((state) => {
    return state.maskDoc
  })

  const count = maskRefIdsOf(doc).length
  const max = imageMaskRefMax(currentImagePreset(presetId))

  return (
    <span data-mask-ref-count className="text-xxs font-semibold text-fg/80">
      {`Refs ${String(count)}/${String(max)}`}
    </span>
  )
}
