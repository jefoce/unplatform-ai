'use client'

import { isNil } from 'lodash-es'
import { ImagePlus, Paintbrush } from 'lucide-react'

import { canTakeMask } from '@/core/mask/images'
import type { ImagePreset } from '@/core/presets/image/types'
import { useProviderReady } from '@/features/generator/use-provider-ready'
import { cn } from '@/lib/cn'
import { BAR_ICON_CLASSES } from '@/ui/Chip'
import { Tooltip } from '@/ui/Tooltip'

import { openReferencePicker } from './image-picker'
import { openMaskPrimaryPicker } from './mask-picker'
import { useImageGeneratorStore } from './store'

interface ImagePromptAddButtonsProps {
  preset: ImagePreset
}

function handleMaskClick(): void {
  openMaskPrimaryPicker()
}

function handleAddReferences(): void {
  openReferencePicker()
}

/**
 * Mask and reference buttons for the image prompt bar.
 */
export function ImagePromptAddButtons(props: ImagePromptAddButtonsProps) {
  const { preset } = props
  const provider = useProviderReady(preset.id, 'image')

  const maskPrimaryImageId = useImageGeneratorStore((state) => {
    return state.maskPrimaryImageId
  })

  const isMaskActive = !isNil(maskPrimaryImageId)
  const isMaskCapable = canTakeMask(preset)
  const isMaskDisabled = !isMaskCapable || !provider.isReady
  const maskTooltip = provider.reason ?? 'Mask'
  const maskActiveAttr = isMaskActive ? 'true' : undefined

  return (
    <>
      <Tooltip content={maskTooltip}>
        <button
          type="button"
          data-mask-toggle
          data-mask-active={maskActiveAttr}
          aria-label="Mask"
          aria-pressed={isMaskActive}
          title={provider.reason ?? undefined}
          onClick={handleMaskClick}
          disabled={isMaskDisabled}
          className={cn(
            BAR_ICON_CLASSES,
            isMaskActive && 'bg-accent/15 text-accent hover:text-accent',
            isMaskDisabled && 'cursor-not-allowed opacity-40',
          )}
        >
          <Paintbrush size={14} aria-hidden />
        </button>
      </Tooltip>

      <Tooltip content="Add references">
        <button
          type="button"
          data-add-reference
          data-landmark="image-add-reference"
          aria-label="Add references"
          onClick={handleAddReferences}
          className={BAR_ICON_CLASSES}
        >
          <ImagePlus size={14} aria-hidden />
        </button>
      </Tooltip>
    </>
  )
}
