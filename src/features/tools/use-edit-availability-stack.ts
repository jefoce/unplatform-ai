'use client'

import { useEffect, useState } from 'react'

import type { EditStack } from '@/core/schemas/edit-stack'
import { getEditStack } from '@/lib/api/edits'

interface UseEditAvailabilityStackParams {
  recordId: string
  isOpen: boolean
  hasEdits: boolean
}

/**
 * Stack used for menu availability, fetched outside the SWR cache.
 * A load started before a tool run must not overwrite the refreshed stack.
 */
export function useEditAvailabilityStack(params: UseEditAvailabilityStackParams): EditStack | null {
  const { recordId, isOpen, hasEdits } = params
  const [stack, setStack] = useState<EditStack | null>(null)

  useEffect(() => {
    if (!isOpen || !hasEdits) {
      return
    }

    let isCurrent = true

    getEditStack(recordId)
      .then((value) => {
        if (isCurrent) {
          setStack(value)
        }
      })
      .catch(() => {
        if (isCurrent) {
          setStack(null)
        }
      })

    return () => {
      isCurrent = false
    }
  }, [recordId, isOpen, hasEdits])

  return stack
}
