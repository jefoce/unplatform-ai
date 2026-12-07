'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import {
  clearMaskPrimaryRequest,
  type MaskPrimaryRequest,
  useMaskPrimaryRequestStore,
} from '@/features/shared/mask-primary-request'
import { setWorkspaceTab } from '@/features/shared/use-workspace-tab'
import { createImageOutputUpload } from '@/lib/api/images'
import { toastError } from '@/lib/notify'

import { chooseMaskPrimary } from './mask-picker'

/**
 * Copies one history image into uploads, then uses it as the mask primary.
 */
async function applyMaskPrimaryRequest(request: MaskPrimaryRequest): Promise<void> {
  const { item, versionId } = request
  const outputId = item.output?.id

  clearMaskPrimaryRequest()

  if (isNil(outputId)) {
    return
  }

  try {
    const upload = await createImageOutputUpload({
      recordId: item.recordId,
      outputId,
      versionId,
    })

    await chooseMaskPrimary(upload, item.recordId)
    setWorkspaceTab('image')
  } catch (error) {
    toastError(error)
  }
}

/**
 * Applies the Tools mask pick once the image prompt bar is mounted.
 */
export function useMaskPrimaryRequest(): void {
  const request = useMaskPrimaryRequestStore((state) => {
    return state.request
  })

  useEffect(() => {
    if (isNil(request)) {
      return
    }

    void applyMaskPrimaryRequest(request)
  }, [request])
}
