'use client'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { RetryImage } from '@/ui/RetryImage'

import { refVersionThumb } from './reference-versions'

const PREVIEW_MAX = 480

interface ReferenceVersionPreviewProps {
  recordId: string
  version: EditVersion
}

/**
 * Large preview of one reference version, capped to the viewport.
 */
export function ReferenceVersionPreview(props: ReferenceVersionPreviewProps) {
  const { recordId, version } = props
  const width = version.width > 0 ? version.width : PREVIEW_MAX
  const height = version.height > 0 ? version.height : PREVIEW_MAX
  const scale = Math.min(1, PREVIEW_MAX / Math.max(width, height))

  return (
    <span
      className="relative block shrink-0 overflow-hidden rounded-chip bg-vignette-mid"
      style={{
        width: Math.round(width * scale),
        height: Math.round(height * scale),
        maxWidth: `min(${String(PREVIEW_MAX)}px, 45vw)`,
        maxHeight: `min(${String(PREVIEW_MAX)}px, 75vh)`,
      }}
    >
      <RetryImage
        key={version.id}
        src={refVersionThumb({ recordId, version, w: PREVIEW_MAX })}
        alt={version.label}
        className="size-full object-contain"
      />
    </span>
  )
}
