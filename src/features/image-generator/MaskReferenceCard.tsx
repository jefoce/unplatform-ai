'use client'

import { isNil } from 'lodash-es'
import { TriangleAlert } from 'lucide-react'

import type { UploadItem } from '@/core/schemas/upload-item'
import { ReferenceRemoveButton } from '@/features/generator/references/ReferenceRemoveButton'
import { thumbUrl } from '@/lib/api/media-urls'
import { RetryImage } from '@/ui/RetryImage'
import { Tooltip } from '@/ui/Tooltip'
import { WARNING_SURFACE_CLASSES } from '@/ui/warning-surface'

import { ImageMaskRefCount } from './ImageMaskRefCount'

interface MaskReferenceCardProps {
  upload?: UploadItem
  isUploadsLoading?: boolean
  warning?: string | null
  onOpen: () => void
  onRemove: () => void
}

/**
 * Primary mask card: the chosen image full bleed under a glossy MASK label.
 * The remove control sits outside the clipped surface so its corner is whole.
 */
export function MaskReferenceCard(props: MaskReferenceCardProps) {
  const { upload, isUploadsLoading, warning } = props
  const isPending = isUploadsLoading === true && isNil(upload)

  return (
    <div className="group relative h-16 w-40 shrink-0">
      <div
        data-mask-reference-card
        className="relative size-full overflow-hidden rounded-chip bg-surface-2 ring-1 ring-line-strong"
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
          className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-linear-to-b from-fg/20 to-transparent"
        />

        <button
          type="button"
          onClick={props.onOpen}
          aria-label="Open mask"
          className="absolute inset-0 z-10 cursor-pointer"
        />

        {Boolean(warning) && (
          <Tooltip content={warning} className={WARNING_SURFACE_CLASSES}>
            <span
              data-mask-warning
              aria-label={warning ?? undefined}
              className="absolute top-1 left-1 z-20 flex size-4 items-center justify-center rounded-chip text-amber"
            >
              <TriangleAlert size={12} aria-hidden />
            </span>
          </Tooltip>
        )}

        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 flex flex-col items-end justify-center gap-0.5 pr-3">
          <span className="text-sm font-bold tracking-wide text-accent">MASK</span>
          <ImageMaskRefCount />
        </div>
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
