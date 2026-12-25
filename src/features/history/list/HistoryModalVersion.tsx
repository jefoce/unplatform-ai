'use client'

import type { ReactNode } from 'react'

import { THUMB_WIDTH } from '@/core/constants'
import { editCoverRef } from '@/core/edits/edit-stack-types'
import { soundRevOf } from '@/core/edits/stack-summary'
import type { RecordKind } from '@/core/feed/grid-item'
import { pixelAspect } from '@/core/media/aspect'
import { extWithDot, mimeFromExt } from '@/core/media/media-kinds'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { LazyVideo } from '@/features/player/LazyVideo'
import { StageImage } from '@/features/preview/StageImage'
import { mediaUrl, thumbUrl } from '@/lib/api/media-urls'
import { AlphaChecker } from '@/ui/AlphaChecker'
import { MediaBox } from '@/ui/MediaBox'
import { recordZoomKey } from '@/ui/zoom-store'
import { ZoomLayer } from '@/ui/ZoomLayer'

interface HistoryModalVersionProps {
  recordId: string
  recordKind: RecordKind
  version: EditVersion
  isSuspended?: boolean
  overlay?: ReactNode
  isMediaHidden?: boolean
}

/**
 * One edit version on the viewer stage in place of the card cover.
 */
export function HistoryModalVersion(props: HistoryModalVersionProps) {
  const {
    recordId,
    recordKind,
    version,
    isSuspended = false,
    overlay,
    isMediaHidden = false,
  } = props

  const ref = editCoverRef({ recordId, versionId: version.id })
  const aspect = pixelAspect(version.width, version.height) ?? 16 / 9

  if (recordKind === 'video') {
    const ext = extWithDot(version.file)
    const mime = mimeFromExt(ext)
    const soundRev = soundRevOf(version)
    const soundRef = editCoverRef({ recordId, versionId: version.id, soundRev })
    const src = mediaUrl(soundRef, mime ?? undefined)

    return (
      <MediaBox aspect={aspect}>
        <LazyVideo
          key={src}
          id={`version-${version.id}`}
          src={src}
          poster={thumbUrl({ ref, w: 1280 })}
          fits={{ poster: 'contain', video: 'contain' }}
          seekKeys="shiftArrows"
          isSuspended={isSuspended}
          className="size-full"
        />
      </MediaBox>
    )
  }

  const previewSrc = thumbUrl({ ref: version.file, w: THUMB_WIDTH })

  const image = (
    <StageImage
      src={mediaUrl(ref)}
      mediaRef={ref}
      alt={version.label}
      fit="cover"
      previewSrc={previewSrc}
    />
  )

  let content = image

  if (version.hasAlpha) {
    content = <AlphaChecker className="absolute inset-0">{image}</AlphaChecker>
  }

  return (
    <ZoomLayer resetKey={version.id} stateKey={recordZoomKey(recordId)} aspect={aspect}>
      <MediaBox aspect={aspect} overlay={overlay} isContentHidden={isMediaHidden}>
        {content}
      </MediaBox>
    </ZoomLayer>
  )
}
