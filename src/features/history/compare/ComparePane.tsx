'use client'

import { editCoverRef } from '@/core/edits/edit-stack-types'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { AlphaChecker } from '@/features/history/list/AlphaChecker'
import { mediaUrl } from '@/lib/api/media-urls'
import { MediaImage } from '@/ui/MediaImage'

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

  return (
    <div data-compare-pane="" className="relative flex min-w-0 items-center justify-center">
      <span className="absolute top-2 left-2 z-10 rounded-md bg-black/70 px-2 py-0.5 text-xxs text-fg-2">
        {label}
      </span>
      {version.hasAlpha && (
        <AlphaChecker className="absolute inset-0">
          <MediaImage
            src={mediaUrl(editCoverRef({ recordId, versionId: version.id }))}
            alt={label}
            fit="contain"
          />
        </AlphaChecker>
      )}
      {!version.hasAlpha && (
        <MediaImage
          src={mediaUrl(editCoverRef({ recordId, versionId: version.id }))}
          alt={label}
          fit="contain"
        />
      )}
    </div>
  )
}
