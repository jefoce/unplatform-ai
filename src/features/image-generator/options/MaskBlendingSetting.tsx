'use client'

import { isNil } from 'lodash-es'
import { Blend } from 'lucide-react'

import { isOneOf } from '@/core/guards'
import {
  MASK_BLENDING_DEFAULT,
  MASK_BLENDING_LABELS,
  MASK_BLENDING_MODES,
} from '@/core/mask/blending'
import { OptionPopover } from '@/ui/OptionPopover'

import { useImageGeneratorStore } from '../store'

/**
 * Blending choice for a mask result. Natural adds a border mix to the 0.6.0
 * composite, Simple is the 0.6.0 composite unchanged.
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

  const label = MASK_BLENDING_LABELS[blending]
  const hint = blending === 'natural' ? 'smooth edges' : 'plain feather'

  return (
    <div data-mask-blending className="shrink-0">
      <OptionPopover
        label="Blending"
        options={MASK_BLENDING_MODES}
        labels={MASK_BLENDING_LABELS}
        value={blending}
        onValueChange={handleValueChange}
        icon={<Blend size={14} aria-hidden />}
        tooltip={`Blending: ${label} (${hint})`}
      />
    </div>
  )
}
