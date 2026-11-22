'use client'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { AlphaChecker } from '@/features/history/list/AlphaChecker'
import { mediaUrl, thumbUrl } from '@/lib/api/media-urls'
import { MediaImage } from '@/ui/MediaImage'
import { RetryImage } from '@/ui/RetryImage'

interface ComparePaneProps {
  recordId: string
  version: EditVersion
  label: string
}

/**
 * One half of the split compare view.
 */
export function ComparePane(props: ComparePaneProps) {
  const { recordId, version, label } = props
  const ref = editCoverRef({ recordId, versionId: version.id })
  const backdrop = thumbUrl({ ref, w: 64, isBlurred: true })

  return (
    <div data-compare-pane="" className="relative flex min-w-0 items-center justify-center">
      <RetryImage
        src={backdrop}
        alt=""
        aria-hidden
        draggable={false}
        loading="lazy"
        className="pointer-events-none absolute inset-0 size-full scale-110 object-cover opacity-70"
      />

      <span className="absolute top-2 left-2 z-10 rounded-md bg-black/70 px-2 py-0.5 text-xxs text-fg-2">
        {label}
      </span>
      {version.hasAlpha && (
        <AlphaChecker className="absolute inset-0">
          <MediaImage src={mediaUrl(ref)} alt={label} fit="contain" />
        </AlphaChecker>
      )}
      {!version.hasAlpha && <MediaImage src={mediaUrl(ref)} alt={label} fit="contain" />}
    </div>
  )
}
