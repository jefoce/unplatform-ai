'use client'

import { X } from 'lucide-react'

import type { UploadItem } from '@/core/schemas/upload-item'
import { thumbUrl } from '@/lib/api/media-urls'
import { RetryImage } from '@/ui/RetryImage'

export interface MaskRefRow {
  id: string
  label: string
  index: number
  regionIndex: number
  upload: UploadItem
}

interface MaskRefRowTileProps {
  row: MaskRefRow
  onRemove: (id: string) => void
}

/**
 * One linked reference in the mask editor, its upload and most recent area.
 */
export function MaskRefRowTile(props: MaskRefRowTileProps) {
  const { row } = props

  const handleRemove = (): void => {
    props.onRemove(row.id)
  }

  return (
    <div
      data-mask-ref-row
      data-ref-id={row.id}
      className="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-surface-2 p-1.5"
    >
      <span className="size-9 shrink-0 overflow-hidden rounded-md bg-page-2">
        <RetryImage
          src={thumbUrl({ ref: `uploads/${row.upload.id}`, w: 96 })}
          alt=""
          aria-hidden
          className="size-full object-cover"
        />
      </span>

      <p className="min-w-0 flex-1 truncate text-xxs font-semibold text-fg">
        {`Image ${String(row.index + 2)} · Area ${String(row.regionIndex)}`}
      </p>

      <button
        type="button"
        aria-label={`Remove ${row.label}`}
        onClick={handleRemove}
        className="flex size-5 shrink-0 items-center justify-center rounded-md text-fg-3 hover:bg-hover hover:text-fg"
      >
        <X size={12} aria-hidden />
      </button>
    </div>
  )
}
