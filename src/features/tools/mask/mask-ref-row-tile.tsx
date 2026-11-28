'use client'

import { X } from 'lucide-react'
import type { DragEvent } from 'react'

import type { UploadItem } from '@/core/schemas/upload-item'
import { traceDrag } from '@/features/media-picker/drag-trace'
import { LinkedVersionChip } from '@/features/media-picker/references/LinkedVersionChip'
import { thumbUrl } from '@/lib/api/media-urls'
import { cn } from '@/lib/cn'
import { setMediaDrag } from '@/lib/media-drag'
import { RetryImage } from '@/ui/RetryImage'

export interface MaskRefRow {
  id: string
  label: string
  index: number
  usageCount: number
  areaNumbers: number[]
  upload: UploadItem
}

interface MaskRefRowTileProps {
  row: MaskRefRow
  onRequestRemove: (id: string) => void
  onReplaceVersion: (id: string, item: UploadItem) => void
}

/**
 * One reference in the mask editor refs row, with its area numbers.
 */
export function MaskRefRowTile(props: MaskRefRowTileProps) {
  const { row } = props

  const handleRemove = () => {
    props.onRequestRemove(row.id)
  }

  const handleDragStart = (event: DragEvent<HTMLDivElement>) => {
    setMediaDrag(event.dataTransfer, { kind: 'upload', uploadId: row.upload.id })
    traceDrag('dragstart', event.dataTransfer)
  }

  const handleReplaceVersion = (item: UploadItem): void => {
    props.onReplaceVersion(row.id, item)
  }

  return (
    <div
      data-mask-ref-row
      data-ref-id={row.id}
      draggable
      onDragStart={handleDragStart}
      className="group/ref relative size-16 shrink-0 cursor-grab overflow-hidden rounded-lg border border-line bg-page-2"
    >
      <RetryImage
        src={thumbUrl({ ref: `uploads/${row.upload.id}`, w: 160 })}
        alt=""
        aria-hidden
        className="size-full object-cover"
      />

      {row.areaNumbers.length > 0 && (
        <span
          data-mask-ref-area-numbers
          className="pointer-events-none absolute bottom-1 left-1 rounded-full bg-accent px-1.5 text-xxs font-semibold text-on-accent"
        >
          {row.areaNumbers.join(' · ')}
        </span>
      )}

      <span className="pointer-events-none absolute inset-x-0 top-0 bg-linear-to-b from-black/60 to-transparent px-1 pt-0.5 text-xxs font-semibold text-fg">
        {`Image ${String(row.index + 2)}`}
      </span>

      <LinkedVersionChip upload={row.upload} onReplace={handleReplaceVersion} />

      <button
        type="button"
        aria-label={`Remove ${row.label}`}
        onClick={handleRemove}
        className={cn(
          'absolute top-0.5 right-0.5 flex size-6 items-center justify-center rounded-full',
          'pointer-events-none bg-black/60 text-fg opacity-0',
          'group-hover/ref:pointer-events-auto group-hover/ref:opacity-100',
          'focus-visible:pointer-events-auto focus-visible:opacity-100',
          'pointer-coarse:pointer-events-auto pointer-coarse:opacity-100',
        )}
      >
        <X size={12} aria-hidden />
      </button>
    </div>
  )
}
