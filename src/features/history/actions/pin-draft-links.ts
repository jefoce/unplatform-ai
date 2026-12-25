'use client'

import { isEmpty, isNil, uniq } from 'lodash-es'
import { toast } from 'sonner'

import { isNonEmptyString } from '@/core/guards'
import { maskUploadIds } from '@/core/mask/areas'
import type { UploadItem } from '@/core/schemas/upload-item'
import { inputIds } from '@/core/submit-state'
import { useGeneratorStore } from '@/features/generator/store/store'
import { inputFromState } from '@/features/generator/store/store-draft'
import type { GeneratorState } from '@/features/generator/store/store-state'
import type { ImageGeneratorState } from '@/features/image-generator/image-store-types'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { fetchUploadsByIds } from '@/lib/api/generations'
import { pinUpload } from '@/lib/api/uploads'

interface DraftUploadIdsParams {
  video: GeneratorState
  image: ImageGeneratorState
}

function draftUploadIds(params: DraftUploadIdsParams): string[] {
  const { video, image } = params

  return uniq([
    ...inputIds(inputFromState(video)),
    ...(video.parked?.references ?? []),
    ...maskUploadIds(image),
  ])
}

interface UploadMatchesParams {
  upload: UploadItem
  recordId: string
  versionId?: string | null
}

function uploadMatches(params: UploadMatchesParams): boolean {
  const { upload, recordId, versionId } = params

  if (upload.source !== 'link' || upload.sourceRecordId !== recordId) {
    return false
  }

  if (isNil(versionId)) {
    return true
  }

  return isNil(upload.refVersionId) || upload.refVersionId === versionId
}

export interface PinDraftLinksParams {
  recordId: string
  versionId?: string | null
}

/**
 * Pins linked uploads a draft still references before their source is deleted.
 * Returns the number of uploads copied.
 */
export async function pinDraftLinksForDelete(params: PinDraftLinksParams): Promise<number> {
  const { recordId, versionId } = params

  const ids = draftUploadIds({
    video: useGeneratorStore.getState(),
    image: useImageGeneratorStore.getState(),
  })

  if (isEmpty(ids)) {
    return 0
  }

  const uploads = await fetchUploadsByIds(ids).catch(() => {
    return []
  })

  const targets = uploads.filter((upload) => {
    return uploadMatches({ upload, recordId, versionId })
  })

  if (isEmpty(targets)) {
    return 0
  }

  const settled = await Promise.allSettled(
    targets.map((upload) => {
      return pinUpload(upload.id)
    }),
  )

  const pinned = settled.flatMap((result) => {
    if (result.status === 'fulfilled' && isNonEmptyString(result.value?.id)) {
      return [result.value]
    }

    return []
  })

  if (isEmpty(pinned)) {
    return 0
  }

  useGeneratorStore.getState().upsertUploads(pinned)
  useImageGeneratorStore.getState().upsertUploads(pinned)

  const count = pinned.length
  const label = count === 1 ? 'reference' : 'references'

  toast.success(`Pinned ${String(count)} ${label}`)

  return count
}
