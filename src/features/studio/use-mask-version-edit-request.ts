'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import { editMaskVersion } from '@/features/history/actions/edit-mask-version'
import { closeMediaPicker } from '@/features/media-picker/picker/store'
import {
  clearMaskVersionEditRequest,
  useMaskVersionEditRequestStore,
} from '@/lib/mask-version-edit'

/**
 * Applies the mask reopen a version row asked for.
 */
export function useMaskVersionEditRequest(): void {
  const request = useMaskVersionEditRequestStore((state) => {
    return state.request
  })

  useEffect(() => {
    if (isNil(request)) {
      return
    }

    clearMaskVersionEditRequest()
    closeMediaPicker()
    void editMaskVersion(request)
  }, [request])
}
