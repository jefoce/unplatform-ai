'use client'

import { isNil } from 'lodash-es'

import { imageMaskRefMax } from '@/core/mask/images'
import type { MediaKind } from '@/core/media/media-types'
import { getPreset } from '@/core/presets'
import { presetForTab } from '@/core/video-edit/edit-preset'
import { referenceRoom } from '@/features/generator/reference-rules'
import { useGeneratorStore } from '@/features/generator/store/store'
import { maskRefIdsOf } from '@/features/image-generator/mask-doc'
import { currentImagePreset, imageReferenceMax } from '@/features/image-generator/preset'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { useWorkspaceTab } from '@/features/shared/use-workspace-tab'

import { referenceCapReason } from './reference-plan'

export interface ReferenceCap {
  free: number
  max: number
  title: string
  reason: string | null
}

function emptyCap(): ReferenceCap {
  return { free: 0, max: 0, title: '', reason: null }
}

/**
 * Free reference slots of the model in the active prompt bar.
 */
export function useReferenceCap(kind: MediaKind | null): ReferenceCap {
  const tab = useWorkspaceTab()

  const imagePresetId = useImageGeneratorStore((state) => {
    return state.presetId
  })

  const imageReferences = useImageGeneratorStore((state) => {
    return state.references
  })

  const maskPrimaryImageId = useImageGeneratorStore((state) => {
    return state.maskPrimaryImageId
  })

  const maskDoc = useImageGeneratorStore((state) => {
    return state.maskDoc
  })

  const videoPresetId = useGeneratorStore((state) => {
    return state.presetId
  })

  const videoTab = useGeneratorStore((state) => {
    return state.tab
  })

  const videoReferences = useGeneratorStore((state) => {
    return state.references
  })

  const videoUploads = useGeneratorStore((state) => {
    return state.uploadsById
  })

  if (isNil(kind)) {
    return emptyCap()
  }

  if (kind === 'image' && tab === 'image') {
    const preset = currentImagePreset(imagePresetId)
    const isMask = !isNil(maskPrimaryImageId)
    const imageCap = imageReferenceMax(preset)
    const maskCap = imageMaskRefMax(preset)
    const max = isMask ? maskCap : imageCap
    const used = isMask ? maskRefIdsOf(maskDoc).length : imageReferences.length
    const free = Math.max(0, max - used)

    return {
      free,
      max,
      title: preset.title,
      reason: referenceCapReason({ kind, max, free, isMask }),
    }
  }

  const preset = presetForTab(getPreset(videoPresetId), videoTab)

  // The Edit slot holds one video and takes a new one in its place.
  if (videoTab === 'edit' && kind === 'video') {
    return { free: 1, max: 1, title: preset.title, reason: null }
  }

  if (kind === 'unknown') {
    return { free: 0, max: 0, title: preset.title, reason: null }
  }

  const max = preset.references[kind]
  const room = referenceRoom({ preset, references: videoReferences, uploadsById: videoUploads })
  const free = room[kind]

  return {
    free,
    max,
    title: preset.title,
    reason: referenceCapReason({ kind, max, free, isMask: false }),
  }
}
