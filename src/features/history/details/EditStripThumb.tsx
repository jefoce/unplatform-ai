'use client'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { thumbUrl } from '@/lib/api/media-urls'
import { RetryImage } from '@/ui/RetryImage'

import { AlphaChecker } from '../list/AlphaChecker'

interface EditStripThumbProps {
  version: EditVersion
}

/**
 * Hover thumb for one completed version, backed by a checkerboard when it has alpha.
 */
export function EditStripThumb(props: EditStripThumbProps) {
  const { version } = props

  const image = (
    <RetryImage
      src={thumbUrl({ ref: version.file, w: 64 })}
      alt=""
      className="relative z-10 size-full object-cover"
    />
  )

  let content = image

  if (version.hasAlpha) {
    content = <AlphaChecker className="size-full">{image}</AlphaChecker>
  }

  return (
    <div
      data-version-thumb
      className="size-7 shrink-0 overflow-hidden rounded-md opacity-0 transition-opacity group-hover/row:opacity-100"
    >
      {content}
    </div>
  )
}
