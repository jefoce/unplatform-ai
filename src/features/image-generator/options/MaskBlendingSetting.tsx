'use client'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import {
  MASK_BLENDING_DEFAULT,
  MASK_BLENDING_LABELS,
  MASK_BLENDING_MODES,
} from '@/core/mask/blending'
import { SettingsOptionPopover } from '@/features/generator/options/SettingsOptionPopover'

import { useImageGeneratorStore } from '../store'

/**
 * Blending choice for a mask result. Natural runs every blend step, Simple
 * keeps the feather only.
 */
export function MaskBlendingSetting() {
  const blending = useImageGeneratorStore((state) => {
    return state.maskDoc?.blending ?? MASK_BLENDING_DEFAULT
  })

  const hasMaskDoc = useImageGeneratorStore((state) => {
    return !isNil(state.maskDoc)
  })

  const setMaskBlending = useImageGeneratorStore((state) => {
    return state.setMaskBlending
  })

  if (!hasMaskDoc) {
    return null
  }

  const handleValueChange = (value: string): void => {
    if (isOneOf(MASK_BLENDING_MODES, value)) {
      setMaskBlending(value)
    }
  }

  return (
    <div data-mask-blending className="w-36 shrink-0">
      <SettingsOptionPopover
        label="Blending"
        options={MASK_BLENDING_MODES}
        labels={MASK_BLENDING_LABELS}
        value={blending}
        onValueChange={handleValueChange}
        isBar
      />
    </div>
  )
}
