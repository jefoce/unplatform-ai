'use client'

import { isOneOf } from '@/core/guards'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { thumbUrl } from '@/lib/api/media-urls'
import { AlphaChecker } from '@/ui/AlphaChecker'
import { RetryImage } from '@/ui/RetryImage'

const MASK_RESULT_LABELS = ['Mask edit', 'Remove background'] as const

const MASK_FILE_SUFFIX = /-mask-\d+\.png$/i

interface EditStripThumbProps {
  version: EditVersion
}

/**
 * True for mask results, whose sparse pixels vanish in a small sharp thumb.
 */
function isMaskResult(version: EditVersion): boolean {
  if (isOneOf(MASK_RESULT_LABELS, version.label)) {
    return true
  }

  return MASK_FILE_SUFFIX.test(version.file)
}

/**
 * Thumb for one completed version, blurred for mask results so the selection still reads,
 * backed by a checkerboard when it has alpha.
 */
export function EditStripThumb(props: EditStripThumbProps) {
  const { version } = props
  const isMask = isMaskResult(version)

  const image = (
    <RetryImage
      src={thumbUrl({ ref: version.file, w: 64, isBlurred: isMask })}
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
