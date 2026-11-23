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
      className="group relative h-16 w-40 shrink-0 overflow-hidden rounded-md bg-surface-2 ring-1 ring-line-strong"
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

        <span className="relative flex w-1/2 items-center justify-center overflow-hidden bg-accent/20 ring-1 ring-accent/30 backdrop-blur-sm ring-inset linux:bg-surface-2">
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-linear-to-br from-accent/40 via-accent/15 to-accent/5"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-linear-to-b from-white/20 to-transparent"
          />
          <span className="relative text-xs font-semibold tracking-wide text-accent">MASK</span>
        </span>
      </button>

      <ReferenceRemoveButton
        label="mask"
        audioSrc=""
        isAudio={false}
        overlayClass="flex"
        hint="Remove mask and its refs"
        onRemove={props.onRemove}
      />
    </div>
  )
}
