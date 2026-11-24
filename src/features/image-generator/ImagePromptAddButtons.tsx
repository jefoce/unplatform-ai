'use client'

import { isNil } from 'lodash-es'
import { ImagePlus, Paintbrush } from 'lucide-react'

import type { ImagePreset } from '@/core/presets/image/types'
import { cn } from '@/lib/cn'
import { BAR_ICON_CLASSES } from '@/ui/Chip'
import { Tooltip } from '@/ui/Tooltip'

import { openReferencePicker } from './image-picker'
import { openMaskPrimaryPicker } from './mask-picker'
import { isImageMaskCapable } from './preset'
import { useImageGeneratorStore } from './store'

interface ImagePromptAddButtonsProps {
  preset: ImagePreset
}

/**
 * Mask and reference buttons for the image prompt bar.
 */
export function ImagePromptAddButtons(props: ImagePromptAddButtonsProps) {
  const { preset } = props

  const maskPrimaryImageId = useImageGeneratorStore((state) => {
    return state.maskPrimaryImageId
  })

  const isMaskActive = !isNil(maskPrimaryImageId)
  const isMaskCapable = isImageMaskCapable(preset)
  const maskActiveAttr = isMaskActive ? 'true' : undefined
  const tooltip = isMaskActive ? 'Add references in the mask editor' : 'Add references'
  const maskTooltip = isMaskActive ? 'Already in mask mode' : 'Mask'

  const handleMaskClick = (): void => {
    if (isMaskActive) {
      return
    }

    openMaskPrimaryPicker()
  }

  const handleAddReferences = (): void => {
    if (isMaskActive) {
      return
    }

    openReferencePicker()
  }

  return (
    <>
      <Tooltip content={maskTooltip}>
        <button
          type="button"
          data-mask-toggle
          data-mask-active={maskActiveAttr}
          aria-label="Mask"
          aria-pressed={isMaskActive}
          aria-disabled={isMaskActive || undefined}
          onClick={handleMaskClick}
          disabled={!isMaskCapable}
          className={cn(
            BAR_ICON_CLASSES,
            isMaskActive && 'bg-accent/15 text-accent hover:text-accent',
            (isMaskActive || !isMaskCapable) && 'cursor-not-allowed opacity-40',
          )}
        >
          <Paintbrush size={14} aria-hidden />
        </button>
      </Tooltip>

      <Tooltip content={tooltip}>
        <button
          type="button"
          data-add-reference
          data-landmark="image-add-reference"
          aria-label="Add references"
          aria-disabled={isMaskActive || undefined}
          onClick={handleAddReferences}
          className={cn(BAR_ICON_CLASSES, isMaskActive && 'cursor-not-allowed opacity-40')}
        >
          <ImagePlus size={14} aria-hidden />
        </button>
      </Tooltip>
    </>
  )
}
