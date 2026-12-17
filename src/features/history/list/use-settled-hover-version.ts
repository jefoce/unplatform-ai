import { useEffect, useState } from 'react'
import { isNil } from 'lodash-es'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { RecordKind } from '@/core/feed/grid-item'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { mediaUrl } from '@/lib/api/media-urls'

/**
 * Hover intent before a preview is decoded, in ms.
 */
const HOVER_INTENT_MS = 80

interface UseSettledHoverVersionParams {
  target: EditVersion | null
  recordId: string
  recordKind: RecordKind
}

/**
 * Latest hovered version once its image is decoded.
 * Keeps the current version until then and drops loads that went stale.
 */
export function useSettledHoverVersion(params: UseSettledHoverVersionParams): EditVersion | null {
  const { target, recordId, recordKind } = params
  const [settled, setSettled] = useState<EditVersion | null>(null)

  useEffect(() => {
    if (isNil(target)) {
      return
    }

    let isCancelled = false

    const settle = (): void => {
      if (!isCancelled) {
        setSettled(target)
      }
    }

    const timer = setTimeout(() => {
      if (recordKind !== 'image') {
        settle()

        return
      }

      const ref = editCoverRef({ recordId, versionId: target.id })
      const image = new Image()

      image.onload = settle
      image.onerror = settle
      image.src = mediaUrl(ref)
    }, HOVER_INTENT_MS)

    return () => {
      isCancelled = true
      clearTimeout(timer)
    }
  }, [target, recordId, recordKind])

  if (isNil(target)) {
    return null
  }

  return settled
}
