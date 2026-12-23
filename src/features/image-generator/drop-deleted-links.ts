import { isEmpty, isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'

import type { MaskState } from './mask-store-types'
import { useImageGeneratorStore } from './store'

export interface DropDeletedMaskLinksParams {
  recordId: string
  versionId?: string | null
}

interface UploadMatchesParams {
  upload: UploadItem
  recordId: string
  versionId: string | null
}

function uploadMatchesDelete(params: UploadMatchesParams): boolean {
  const { upload, recordId, versionId } = params

  if (upload.sourceRecordId !== recordId) {
    return false
  }

  if (isNil(versionId)) {
    return true
  }

  return upload.refVersionId === versionId
}

interface PrimaryGoneParams {
  recordId: string
  versionId: string | null
  affectedIds: string[]
}

function primaryUploadOf(store: MaskState) {
  if (isNil(store.maskPrimaryImageId)) {
    return
  }

  return store.uploadsById[store.maskPrimaryImageId]
}

function isPrimaryGone(params: PrimaryGoneParams): boolean {
  const { recordId, versionId, affectedIds } = params
  const store = useImageGeneratorStore.getState()

  if (isNil(store.maskPrimaryImageId)) {
    return false
  }

  if (affectedIds.includes(store.maskPrimaryImageId)) {
    return true
  }

  if (!isNil(versionId)) {
    return store.maskSourceRecordId === recordId && store.maskDoc?.primaryVersionId === versionId
  }

  return (
    store.maskSourceRecordId === recordId || primaryUploadOf(store)?.sourceRecordId === recordId
  )
}

/**
 * Drops draft uploads tied to a deleted record or version.
 * Clears the mask when its primary source is gone and removes affected refs.
 */
export function dropDeletedMaskLinks(params: DropDeletedMaskLinksParams): void {
  const { recordId, versionId = null } = params
  const store = useImageGeneratorStore.getState()

  const affectedIds = Object.values(store.uploadsById)
    .filter((upload) => {
      return uploadMatchesDelete({ upload, recordId, versionId })
    })
    .map((upload) => {
      return upload.id
    })

  if (isPrimaryGone({ recordId, versionId, affectedIds })) {
    store.clearMask()

    if (!isEmpty(affectedIds)) {
      useImageGeneratorStore.getState().dropMissingReferences(affectedIds)
    }

    return
  }

  if (!isEmpty(affectedIds)) {
    store.dropMissingReferences(affectedIds)
  }
}
