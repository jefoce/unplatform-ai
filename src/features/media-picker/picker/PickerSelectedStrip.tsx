'use client'

import { isEmpty } from 'lodash-es'

import { uploadThumbUrl } from '@/lib/api/media-urls'
import { RetryImage } from '@/ui/RetryImage'

import type { PickerStrip } from './store'

interface PickerSelectedStripProps {
  strip: PickerStrip
}

/**
 * Right-hand column with the uploads already attached to the current mode.
 */
export function PickerSelectedStrip(props: PickerSelectedStripProps) {
  const { strip } = props
  const ids = strip.useSelectedIds()
  const uploadsById = strip.useUploadsById()

  return (
    <aside
      data-picker-strip
      className="flex w-18 shrink-0 flex-col gap-2 border-l border-line pl-2"
    >
      <p className="text-xxs font-medium text-fg-3">
        {strip.label} {ids.length}
      </p>

      {isEmpty(ids) && <p className="text-xxs text-fg-3">None yet</p>}

      <div className="flex min-h-0 flex-col gap-1.5 overflow-y-auto">
        {ids.map((id) => {
          const upload = uploadsById[id]

          return (
            <span
              key={id}
              className="relative aspect-square w-full overflow-hidden rounded-md bg-surface-2 ring-1 ring-line"
            >
              {!isEmpty(upload) && (
                <RetryImage
                  src={uploadThumbUrl(id)}
                  alt={upload.originalName}
                  className="absolute inset-0 size-full object-cover"
                />
              )}
            </span>
          )
        })}
      </div>
    </aside>
  )
}
