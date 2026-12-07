'use client'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { AlphaChecker } from '@/ui/AlphaChecker'
import { RetryImage } from '@/ui/RetryImage'

import {
  REF_VERSION_PREVIEW_MAX,
  refVersionPreviewSize,
  refVersionThumb,
} from './reference-versions'

interface ReferenceVersionPreviewProps {
  recordId: string
  version: EditVersion
}

/**
 * Large preview of one reference version, capped to the viewport.
 */
export function ReferenceVersionPreview(props: ReferenceVersionPreviewProps) {
  const { recordId, version } = props
  const size = refVersionPreviewSize(version)

  let image = (
    <RetryImage
      key={version.id}
      src={refVersionThumb({ recordId, version, w: REF_VERSION_PREVIEW_MAX })}
      alt={version.label}
      className="size-full object-contain"
    />
  )

  if (version.hasAlpha) {
    image = (
      <AlphaChecker as="span" className="block size-full rounded-[inherit]">
        {image}
      </AlphaChecker>
    )
  }

  return (
    <span
      data-version-preview
      className="relative block shrink-0 overflow-hidden rounded-chip bg-vignette-mid"
      style={{
        width: size.width,
        height: size.height,
        maxWidth: `min(${String(REF_VERSION_PREVIEW_MAX)}px, 45vw)`,
        maxHeight: `min(${String(REF_VERSION_PREVIEW_MAX)}px, 75vh)`,
      }}
    >
      {image}
    </span>
  )
}
