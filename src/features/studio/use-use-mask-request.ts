'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import { openUseMask } from '@/features/image-generator/open-use-mask'
import { clearUseMaskRequest, useUseMaskRequestStore } from '@/features/shared/mask-request-store'

/**
 * Applies the Use mask pick once the studio shell is mounted.
 */
export function useUseMaskRequest(): void {
  const request = useUseMaskRequestStore((state) => {
    return state.request
  })

  useEffect(() => {
    if (isNil(request)) {
      return
    }

    clearUseMaskRequest()
    void openUseMask(request)
  }, [request])
}
