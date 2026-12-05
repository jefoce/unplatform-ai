import { uniqBy } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { referenceBlockReason } from '@/features/generator/reference-rules'

export interface ClampedReferences {
  accepted: UploadItem[]
  skipped: number
  reason: string | null
}

interface ClampReferencesParams {
  items: UploadItem[]
  references: string[]
  max: number
}

/**
 * Keeps the image uploads that fit the cap and explains the rest.
 */
export function clampReferences(params: ClampReferencesParams): ClampedReferences {
  const { items, references, max } = params
  const current = new Set(references)

  const offered = uniqBy(items, 'id').filter((item) => {
    return !current.has(item.id)
  })

  const images = offered.filter((item) => {
    return item.kind === 'image'
  })

  const room = Math.max(0, max - references.length)
  const accepted = images.slice(0, room)
  const skipped = offered.length - accepted.length
  const hasForeign = images.length < offered.length

  let reason: string | null = null

  if (skipped > 0) {
    const kind = hasForeign ? 'video' : 'image'
    const kindMax = hasForeign ? 0 : max

    reason = referenceBlockReason({ kind, max: kindMax, room, isImageOnly: true })
  }

  return { accepted, skipped, reason }
}
