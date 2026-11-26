'use client'

import { THUMB_WIDTH } from '@/core/constants'
import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { RecordKind } from '@/core/feed/grid-item'
import { extWithDot, mimeFromExt } from '@/core/media/media-kinds'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { LazyVideo } from '@/features/player/LazyVideo'
import { mediaUrl, thumbUrl } from '@/lib/api/media-urls'
import { AlphaChecker } from '@/ui/AlphaChecker'
import { MediaBox } from '@/ui/MediaBox'
import { MediaImage } from '@/ui/MediaImage'
import { recordZoomKey } from '@/ui/zoom-store'
import { ZoomLayer } from '@/ui/ZoomLayer'

interface HistoryModalVersionProps {
  recordId: string
  recordKind: RecordKind
  version: EditVersion
}

function versionAspect(version: EditVersion): number {
  if (version.width > 0 && version.height > 0) {
    return version.width / version.height
  }

  return 16 / 9
}

/**
 * One edit version on the viewer stage in place of the card cover.
 */
export function HistoryModalVersion(props: HistoryModalVersionProps) {
  const { recordId, recordKind, version } = props
  const ref = editCoverRef({ recordId, versionId: version.id })

  if (recordKind === 'video') {
    const ext = extWithDot(version.file)
    const mime = mimeFromExt(ext)

    return (
      <MediaBox aspect={versionAspect(version)}>
        <LazyVideo
          key={version.id}
          id={`version-${version.id}`}
          src={mediaUrl(ref, mime ?? undefined)}
          poster={thumbUrl({ ref, w: 1280 })}
          posterFit="contain"
          videoFit="contain"
          seekKeys="shiftArrows"
          autoPlay
          className="size-full"
        />
      </MediaBox>
    )
  }

  const previewSrc = thumbUrl({ ref: version.file, w: THUMB_WIDTH })

  return (
    <ZoomLayer
      resetKey={version.id}
      stateKey={recordZoomKey(recordId)}
      aspect={versionAspect(version)}
    >
      <MediaBox aspect={versionAspect(version)}>
        {version.hasAlpha && (
          <AlphaChecker className="absolute inset-0">
            <MediaImage
              src={mediaUrl(ref)}
              alt={version.label}
              fit="cover"
              previewSrc={previewSrc}
            />
          </AlphaChecker>
        )}
        {!version.hasAlpha && (
          <MediaImage src={mediaUrl(ref)} alt={version.label} fit="cover" previewSrc={previewSrc} />
        )}
      </MediaBox>
    </ZoomLayer>
  )
}
