'use client'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import { mediaUrl } from '@/lib/api/media-urls'
import { AlphaChecker } from '@/ui/AlphaChecker'
import { MediaImage } from '@/ui/MediaImage'

interface MattingPreviewProps {
  recordId: string
  versionId: string
  stamp: number
}

/**
 * Recomposed version on a checkerboard, stamped so a new edge reloads it.
 */
export function MattingPreview(props: MattingPreviewProps) {
  const { recordId, versionId, stamp } = props
  const ref = editCoverRef({ recordId, versionId })
  const src = mediaUrl(`${ref}?v=${String(stamp)}`)

  return (
    <div
      data-matting-preview
      className="relative aspect-square overflow-hidden rounded-xl bg-page-2"
    >
      <AlphaChecker className="absolute inset-0">
        <MediaImage src={src} alt="Background removed" fit="contain" />
      </AlphaChecker>
    </div>
  )
}
