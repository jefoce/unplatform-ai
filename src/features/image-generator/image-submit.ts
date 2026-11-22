'use client'

import { isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'

import { CATALOG_MISSING_REASON } from '@/core/catalog'
import { findImagePreset } from '@/core/presets/image'
import { type ImagePreset } from '@/core/presets/image/types'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { issueText } from '@/core/validation/common'
import { validateImageInput } from '@/core/validation/image'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { requestNotifications } from '@/features/shared/request-notifications'
import { refreshCredits } from '@/lib/api/credits'
import { freshPresetReason } from '@/lib/api/endpoints-status'
import { createImage } from '@/lib/api/images'
import { saveMaskFiles } from '@/lib/api/masks'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import { imageDraftForPreset } from './image-draft'
import { imageInputFromState } from './image-submit-input'
import { masksForSubmit } from './mask-draft'
import { useImageGeneratorStore } from './store'
import { discardMaskFiles, EMPTY_MASK_FILES } from './store-mask-actions'

/**
 * Notes for the image draft fields that a new preset changed.
 */
function draftNotes(before: ImageGenerationInput, after: ImageGenerationInput): string[] {
  const notes: string[] = []

  if (after.resolution !== before.resolution) {
    const value = after.resolution ?? 'none'

    notes.push(`Resolution set to ${value}`)
  }

  if (after.aspectRatio !== before.aspectRatio) {
    notes.push(`Aspect set to ${after.aspectRatio}`)
  }

  const removed = before.references.length - after.references.length

  if (removed > 0) {
    const suffix = removed === 1 ? '' : 's'

    notes.push(`Removed ${removed} image reference${suffix}`)
  }

  return notes
}

/**
 * Preset for the draft, after the freshness check. Null means a toast was shown.
 */
async function readyPreset(id: string): Promise<ImagePreset | null> {
  const fresh = await freshPresetReason(id)

  if (!isNil(fresh)) {
    toast.error(fresh)

    return null
  }

  const preset = findImagePreset(id)

  if (isNil(preset)) {
    toast.error(CATALOG_MISSING_REASON)
  }

  return preset ?? null
}

function keptMaskFiles(masks: string[] | undefined, maskFiles: string[]): string[] {
  if (isEmpty(masks)) {
    return EMPTY_MASK_FILES
  }

  return maskFiles
}

/**
 * Validates the current image draft, then submits it through the image API.
 */
export async function submitImageDraft(): Promise<void> {
  const state = useImageGeneratorStore.getState()

  try {
    const preset = await readyPreset(state.presetId)

    if (isNil(preset)) {
      return
    }

    await masksForSubmit()

    const current = useImageGeneratorStore.getState()
    const before = imageInputFromState(current, useMaskRegionsStore.getState().regions)
    const input = imageDraftForPreset(before, preset)
    const notes = draftNotes(before, input)

    if (notes.length > 0) {
      toast(notes.join(' \u00b7 '))
    }

    const maskFiles = keptMaskFiles(input.masks, current.maskFiles)

    useImageGeneratorStore.setState({
      ...input,
      maskPrimaryImageId: input.maskPrimaryImageId ?? null,
      maskRefIds: input.maskRefIds ?? [],
      maskFiles,
      masks: [...(input.masks ?? [])],
    })

    const problems = validateImageInput(preset, input)

    if (problems.length > 0) {
      const [message = 'Invalid input'] = problems.map(issueText)

      toast.error(message)

      return
    }

    requestNotifications()

    await createImage(input)
    const message = input.count > 1 ? `Generating ${input.count} images` : 'Generating image'

    toast.success(message)
    await Promise.all([refreshImages(), refreshCredits(true)])
  } catch (error) {
    toastError(error)
  }
}

async function persistMaskSet(masks: string[]): Promise<void> {
  const previous = useImageGeneratorStore.getState().maskFiles
  const maskFiles = await saveMaskFiles(masks)

  useImageGeneratorStore.setState({ maskFiles })
  useImageGeneratorStore.getState().setMasks([...masks])
  discardMaskFiles(previous)
}

/**
 * Stores the applied editor masks as the prompt box MASK ref.
 * The prompt box Generate button is the only run path.
 */
export async function storeMaskGeneration(masks: string[]): Promise<void> {
  try {
    await persistMaskSet(masks)
  } catch (error) {
    toastError(error)
  }
}
