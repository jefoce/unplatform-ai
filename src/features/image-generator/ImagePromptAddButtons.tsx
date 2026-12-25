'use client'

import { isNil } from 'lodash-es'
import { Box, ImagePlus, Paintbrush } from 'lucide-react'

import { canTakeMask } from '@/core/mask/images'
import type { ImagePreset } from '@/core/presets/image/types'
import { useProviderReady } from '@/features/generator/use-provider-ready'
import { useSceneBuilderStore } from '@/features/shared/scene-builder-store'
import { cn } from '@/lib/cn'
import { BAR_ICON_CLASSES } from '@/ui/Chip'
import { Tooltip } from '@/ui/Tooltip'

import { openReferencePicker } from './image-picker'
import { openMaskPrimaryPicker } from './mask-picker'
import { imageReferenceMax } from './preset'
import { useImageGeneratorStore } from './store'

interface ImagePromptAddButtonsProps {
  preset: ImagePreset
}

function handleMaskClick(): void {
  openMaskPrimaryPicker()
}

/** A new shot. Saved 3D scenes are one click away in its Add tab. */
function handleScene(): void {
  useSceneBuilderStore.getState().open({
    purpose: 'image',
    source: { kind: 'new', mode: 'still' },
  })
}

function handleAddReferences(): void {
  openReferencePicker()
}

/**
 * Mask, 3D and reference buttons for the image prompt bar.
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
  const hasReferences = imageReferenceMax(preset) > 0
  const sceneTooltip = hasReferences ? 'Make in 3D' : 'This model takes no references'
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

      <Tooltip content={sceneTooltip}>
        <button
          type="button"
          data-scene-open
          aria-label="Make in 3D"
          onClick={handleScene}
          disabled={!hasReferences}
          className={cn(BAR_ICON_CLASSES, !hasReferences && 'cursor-not-allowed opacity-40')}
        >
          <Box size={14} aria-hidden />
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
