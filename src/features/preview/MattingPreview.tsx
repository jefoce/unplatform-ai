'use client'

import { GREEN_SCREEN_RGB } from '@/core/constants'
import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { RecordKind } from '@/core/feed/grid-item'
import { LazyVideo } from '@/features/player/LazyVideo'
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
 * A video version paints the green screen behind the player instead.
 */
export function MattingPreview(props: MattingPreviewProps) {
  const { kind, recordId, versionId, stamp } = props
  const ref = editCoverRef({ recordId, versionId })
  const src = mediaUrl(`${ref}?v=${String(stamp)}`)
  const [red, green, blue] = GREEN_SCREEN_RGB
  const greenScreen = `rgb(${String(red)}, ${String(green)}, ${String(blue)})`

  let preview = <MediaImage src={src} alt="Background removed" fit="contain" />

  if (kind === 'video') {
    preview = (
      <LazyVideo
        id={`matting-preview-${recordId}-${versionId}`}
        src={src}
        alt="Background removed video"
        className="size-full bg-transparent [&_video]:bg-transparent"
        autoLoad
      />
    )
  }

  return (
    <div
      data-matting-preview
      className="relative aspect-square overflow-hidden rounded-control bg-page-2"
      style={{ backgroundColor: greenScreen }}
    >
      {kind === 'image' && <AlphaChecker className="absolute inset-0">{preview}</AlphaChecker>}
      {kind === 'video' && preview}
    </div>
  )
}
