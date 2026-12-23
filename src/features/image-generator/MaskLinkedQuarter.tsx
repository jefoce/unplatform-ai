'use client'

import { Maximize2 } from 'lucide-react'

import type { UploadItem } from '@/core/schemas/upload-item'
import { openPreview } from '@/features/preview/preview-store'
import { thumbUrl } from '@/lib/api/media-urls'
import { RetryImage } from '@/ui/RetryImage'

interface MaskLinkedQuarterProps {
  upload: UploadItem
  uploads: UploadItem[]
}

/**
 * One linked ref quarter, a preview button on hover.
 */
export function MaskLinkedQuarter(props: MaskLinkedQuarterProps) {
  const { upload, uploads } = props

  const handleOpen = (): void => {
    openPreview({
      items: uploads,
      index: uploads.findIndex((item) => {
        return item.id === upload.id
      }),
      allowUse: false,
    })
  }

  return (
    <button
      type="button"
      data-mask-linked-quarter
      aria-label={`Preview ${upload.originalName}`}
      onClick={handleOpen}
      className="group/quarter relative size-7 overflow-hidden rounded-chip bg-surface-2"
    >
      <RetryImage
        src={thumbUrl({ ref: `uploads/${upload.id}`, w: 80 })}
        alt={upload.originalName}
        draggable={false}
        className="size-full object-cover"
      />
      <span
        aria-hidden
        className="absolute inset-0 flex items-center justify-center bg-scrim/50 opacity-0 transition-opacity group-hover/quarter:opacity-100"
      >
        <Maximize2 size={12} aria-hidden />
      </span>
    </button>
  )
}
