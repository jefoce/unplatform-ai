'use client'

import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { ImageMaskRefCount } from '@/features/image-generator/ImageMaskRefCount'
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
 * Primary mask card: the chosen image full bleed under a glossy MASK label.
 */
export function MaskReferenceCard(props: MaskReferenceCardProps) {
  const { upload, isUploadsLoading } = props
  const isPending = isUploadsLoading === true && isNil(upload)

  return (
    <div
      data-mask-reference-card
      className="group relative h-16 w-40 shrink-0 overflow-hidden rounded-md bg-surface-2 ring-1 ring-line-strong"
    >
      {!isNil(upload) && (
        <RetryImage
          src={thumbUrl({ ref: `uploads/${upload.id}`, w: 320 })}
          alt={upload.originalName}
          draggable={false}
          className="absolute inset-0 size-full object-cover"
        />
      )}

      {isPending && <span aria-hidden className="absolute inset-0 animate-pulse bg-surface-2" />}

      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 w-[65%] bg-linear-to-r from-transparent via-accent/25 to-accent/45 linux:hidden"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 hidden w-[65%] bg-linear-to-r from-transparent to-surface-2/90 linux:block"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-linear-to-b from-white/20 to-transparent"
      />

      <button
        type="button"
        onClick={props.onOpen}
        aria-label="Open mask"
        className="absolute inset-0 z-10 cursor-pointer"
      />

      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 flex flex-col items-end justify-center gap-0.5 pr-3">
        <span className="text-sm font-bold tracking-wide text-accent">MASK</span>
        <ImageMaskRefCount />
      </div>

      <ReferenceRemoveButton
        label="mask"
        audioSrc=""
        isAudio={false}
        overlayClass="hidden group-hover:flex"
        hint="Remove mask and its refs"
        onRemove={props.onRemove}
      />
    </div>
  )
}
