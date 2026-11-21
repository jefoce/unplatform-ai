'use client'

import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { thumbUrl } from '@/lib/api/media-urls'
import { RetryImage } from '@/ui/RetryImage'

import { ReferenceRemoveButton } from './ReferenceRemoveButton'

interface MaskReferenceCardProps {
  upload?: UploadItem
  isUploadsLoading?: boolean
  onOpen: () => void
  onRemove: () => void
}

/**
 * Primary mask card: the chosen image beside a glossy MASK label.
 */
export function MaskReferenceCard(props: MaskReferenceCardProps) {
  const { upload, isUploadsLoading } = props
  const isPending = isUploadsLoading === true && isNil(upload)

  return (
    <div
      data-mask-reference-card
      className="group relative h-16 w-32 shrink-0 overflow-hidden rounded-md bg-surface-2 ring-1 ring-line-strong"
    >
      <button
        type="button"
        onClick={props.onOpen}
        aria-label="Open mask"
        className="flex size-full cursor-pointer text-left"
      >
        <span className="relative w-1/2 overflow-hidden bg-black/40">
          {!isNil(upload) && (
            <RetryImage
              src={thumbUrl({ ref: `uploads/${upload.id}`, w: 320 })}
              alt={upload.originalName}
              draggable={false}
              className="absolute inset-0 size-full object-cover"
            />
          )}

          {isPending && (
            <span aria-hidden className="absolute inset-0 animate-pulse bg-surface-2" />
          )}
        </span>

        <span className="relative flex w-1/2 flex-col justify-end overflow-hidden bg-linear-to-br from-accent/30 via-surface-2 to-accent/10 p-1.5 ring-1 ring-white/15 ring-inset">
          <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-linear-to-b from-white/15 to-transparent" />
          <span className="relative text-xs font-semibold tracking-wide text-accent">MASK</span>
        </span>
      </button>

      <ReferenceRemoveButton
        label="mask"
        audioSrc=""
        isAudio={false}
        overlayClass="flex"
        onRemove={props.onRemove}
      />
    </div>
  )
}
