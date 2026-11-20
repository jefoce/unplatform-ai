'use client'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { RecordKind } from '@/core/feed/grid-item'
import { mediaUrl } from '@/lib/api/media-urls'
import { AlphaChecker } from '@/ui/AlphaChecker'
import { MediaImage } from '@/ui/MediaImage'

interface MattingPreviewProps {
  kind: RecordKind
  recordId: string
  versionId: string
  stamp: number
}

/**
 * Recomposed version on a checkerboard, stamped so a new edge reloads it.
 * Video versions play in place.
 */
export function MattingPreview(props: MattingPreviewProps) {
  const { kind, recordId, versionId, stamp } = props
  const ref = editCoverRef({ recordId, versionId })
  const src = mediaUrl(`${ref}?v=${String(stamp)}`)
  let preview = <MediaImage src={src} alt="Background removed" fit="contain" />

  if (kind === 'video') {
    preview = (
      <video
        data-matting-preview-video
        src={src}
        aria-label="Background removed video"
        className="size-full object-contain"
        autoPlay
        loop
        muted
        playsInline
      />
    )
  }

  return (
    <div
      data-matting-preview
      className="relative aspect-square overflow-hidden rounded-xl bg-page-2"
    >
      <AlphaChecker className="absolute inset-0">{preview}</AlphaChecker>
    </div>
  )
}
