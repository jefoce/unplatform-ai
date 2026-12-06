'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { CATALOG_MISSING_REASON } from '@/core/catalog'
import type { MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import type { MaskRegion } from '@/core/mask/regions'
import { findImagePreset } from '@/core/presets/image'
import { type ImagePreset } from '@/core/presets/image/types'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { issueText } from '@/core/validation/common'
import { validateImageInput } from '@/core/validation/image'
import { requestNotifications } from '@/features/shared/request-notifications'
import { refreshCredits } from '@/lib/api/credits'
import { freshPresetReason } from '@/lib/api/endpoints-status'
import { newIdempotencyKey } from '@/lib/api/idempotency'
import { createImage } from '@/lib/api/images'
import { saveMaskFiles } from '@/lib/api/masks'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import { imageDraftForPreset } from './image-draft'
import { imageInputFromState } from './image-submit-input'
import { discardMaskFiles } from './mask-doc'
import { masksForSubmit } from './mask-draft'
import { useImageGeneratorStore } from './store'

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
    const before = imageInputFromState(current)
    const input = imageDraftForPreset({ ...before, maskDoc: current.maskDoc }, preset)
    const notes = draftNotes(before, input)

    if (notes.length > 0) {
      toast(notes.join(' \u00b7 '))
    }

    useImageGeneratorStore.setState({
      ...input,
      maskPrimaryImageId: input.maskPrimaryImageId,
      maskDoc: input.maskDoc,
      masks: [...(input.masks ?? [])],
    })

    // The submit body carries the stored area doc so Reuse can restore it.
    const submit = imageInputFromState(useImageGeneratorStore.getState())
    const problems = validateImageInput(preset, submit)

    if (problems.length > 0) {
      const [message = 'Invalid input'] = problems.map(issueText)

      toast.error(message)

      return
    }

    requestNotifications()

    await createImage(submit, newIdempotencyKey())
    const message = input.count > 1 ? `Generating ${input.count} images` : 'Generating image'

    toast.success(message)
    await Promise.all([refreshImages(), refreshCredits(true)])
  } catch (error) {
    toastError(error)
  }
}

interface PersistMaskSetParams {
  masks: string[]
  rects: readonly (MaskAreaRect | null)[]
  shapes: readonly MaskAreaShape[]
  regions: readonly MaskRegion[]
}

async function persistMaskSet(params: PersistMaskSetParams): Promise<void> {
  const { masks, rects, shapes, regions } = params
  const previous = useImageGeneratorStore.getState().maskDoc
  const files = await saveMaskFiles(masks)

  useImageGeneratorStore.getState().setMasks({ masks: [...masks], files, rects, shapes, regions })
  discardMaskFiles(previous)
}

/**
 * Stores the applied editor masks as the prompt box MASK ref.
 * The prompt box Generate button is the only run path.
 */
export async function storeMaskGeneration(params: PersistMaskSetParams): Promise<void> {
  try {
    await persistMaskSet(params)
  } catch (error) {
    toastError(error)
  }
}
