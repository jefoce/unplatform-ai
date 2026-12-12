'use client'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { thumbUrl } from '@/lib/api/media-urls'
import { AlphaChecker } from '@/ui/AlphaChecker'
import { RetryImage } from '@/ui/RetryImage'

interface EditStripThumbProps {
  version: EditVersion
}

/**
 * Thumb for one completed version, backed by a checkerboard when it has alpha.
 */
export function EditStripThumb(props: EditStripThumbProps) {
  const { version } = props

  const image = (
    <RetryImage
      src={thumbUrl({ ref: version.file, w: 64 })}
      alt=""
      hasCheckerBackdrop={version.hasAlpha}
      className="relative z-10 size-full object-cover"
    />
  )

  let content = image

  if (version.hasAlpha) {
    content = <AlphaChecker className="size-full">{image}</AlphaChecker>
  }

  return (
    <div data-version-thumb className="relative size-7 shrink-0 overflow-hidden rounded-chip">
      {content}
    </div>
  )
}
