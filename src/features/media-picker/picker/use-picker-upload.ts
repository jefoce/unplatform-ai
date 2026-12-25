'use client'

import { useCallback } from 'react'
import { isNil, uniqBy } from 'lodash-es'
import { useSWRConfig } from 'swr'

import type { UploadItem } from '@/core/schemas/upload-item'

import { type UploadQueue, useUploadQueue } from '../uploads/use-upload-queue'
import { pickUpload } from './picker-run'
import { type PickerRequest, useMediaPickerStore } from './store'

interface UsePickerUploadParams {
  request: PickerRequest

  /** An embedded picker is not in the store. It lives as long as its editor. */
  isEmbedded: boolean
}

export interface PickerUpload {
  queue: UploadQueue
  handleUploaded: (items: UploadItem[]) => void
}

/** Applies uploaded files through the request mode, closing after a pick. */
function applyUploaded(request: PickerRequest, items: UploadItem[]): void {
  const unique = uniqBy(items, 'id')

  if (request.mode.kind === 'toggle') {
    const selected = request.mode.getSelectedIds()

    for (const item of unique) {
      if (selected.includes(item.id)) {
        continue
      }

      request.mode.onToggle(item)
    }

    return
  }

  const [item] = unique

  if (isNil(item)) {
    return
  }

  pickUpload(request.mode, item)
}

/** Upload queue for the picker upload tile. */
export function usePickerUpload(params: UsePickerUploadParams): PickerUpload {
  const { request, isEmbedded } = params
  const { mutate } = useSWRConfig()

  const refreshUploads = useCallback(() => {
    void mutate(
      (key) => {
        return Array.isArray(key) && key[0] === 'uploads'
      },
      undefined,
      {
        revalidate: true,
      },
    )
  }, [mutate])

  const handleUploaded = useCallback(
    (items: UploadItem[]) => {
      refreshUploads()

      // Escape or another picker cancels the attach. The files stay in Uploads.
      if (!isEmbedded && useMediaPickerStore.getState().request !== request) {
        return
      }

      applyUploaded(request, items)
    },
    [isEmbedded, refreshUploads, request],
  )

  const queue = useUploadQueue(handleUploaded)

  return { queue, handleUploaded }
}
