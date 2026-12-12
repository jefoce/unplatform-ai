'use client'

import { type KeyboardEvent, type MouseEvent, useRef } from 'react'
import { isNil } from 'lodash-es'
import { Trash2 } from 'lucide-react'

import { isMediaDragPayload } from '@/core/media/drag-payload'
import type { UploadItem } from '@/core/schemas/upload-item'
import { LinkedVersionChip } from '@/features/media-picker/references/LinkedVersionChip'
import type { MaskRefItem } from '@/features/shared/mask-refs-store'
import { resolveMediaDrag } from '@/features/shared/media/resolve-media-drag'
import { cn } from '@/lib/cn'
import { isOwnEvent } from '@/lib/events'
import { toastError } from '@/lib/notify'
import { usePointerDropTarget } from '@/ui/use-pointer-drag'

import type { MaskAreaItem } from './mask-area-model'
import { MaskLayerSwatch } from './mask-layer-swatch'

interface MaskLayerRowProps {
  area: MaskAreaItem
  number: number
  reference: MaskRefItem | null
  width: number
  height: number
  isSelected: boolean
  onSelect: (id: string) => void
  onDelete: (id: string) => void
  onDropUpload: (areaId: string, item: UploadItem) => void
  onReplaceVersion: (refId: string, item: UploadItem) => void
}

const ROW_CLASSES = 'flex h-10 shrink-0 items-center gap-2 rounded-chip px-1 text-left'

/**
 * One mask layer row, with its swatch, reference and delete button.
 */
export function MaskLayerRow(props: MaskLayerRowProps) {
  const { area, number, reference: maskReference, width, height, isSelected } = props
  const rowRef = useRef<HTMLDivElement>(null)

  const handleDrop = (payload: unknown): void => {
    if (!isMediaDragPayload(payload)) {
      return
    }

    const run = async (): Promise<void> => {
      try {
        const item = await resolveMediaDrag(payload)

        if (!isNil(item)) {
          props.onDropUpload(area.id, item)
        }
      } catch (error) {
        toastError(error, 'Could not set this reference')
      }
    }

    void run()
  }

  usePointerDropTarget({ ref: rowRef, accepts: isMediaDragPayload, onDrop: handleDrop })

  const handleSelect = (event: MouseEvent<HTMLDivElement>): void => {
    if (!isOwnEvent(event)) {
      return
    }

    props.onSelect(area.id)
  }

  const handleDelete = (event: MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation()
    props.onDelete(area.id)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.target !== event.currentTarget) {
      return
    }

    if (event.key !== 'Enter' && event.key !== ' ') {
      return
    }

    event.preventDefault()
    props.onSelect(area.id)
  }

  const handleReplace = (item: UploadItem): void => {
    if (!isNil(maskReference)) {
      props.onReplaceVersion(maskReference.id, item)
    }
  }

  return (
    <div
      ref={rowRef}
      data-mask-layer-row
      data-area-id={area.id}
      data-selected={isSelected}
      role="button"
      tabIndex={0}
      onClick={handleSelect}
      onKeyDown={handleKeyDown}
      className={cn(ROW_CLASSES, isSelected && 'bg-surface-2')}
    >
      <MaskLayerSwatch area={area} width={width} height={height} />

      {!isNil(maskReference) && (
        <span className="relative flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-chip bg-surface-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- upload thumb from /api/media */}
          <img src={maskReference.src} alt="" className="size-7 object-cover" data-mask-layer-ref />
          <LinkedVersionChip upload={maskReference.upload} onReplace={handleReplace} />
        </span>
      )}

      <span data-mask-layer-number className="min-w-0 flex-1 truncate text-xs text-fg-2">
        Layer {number}
      </span>

      <button
        type="button"
        aria-label={`Delete layer ${String(number)}`}
        onClick={handleDelete}
        className="flex size-7 shrink-0 items-center justify-center rounded-chip text-fg-3 hover:bg-hover-strong"
      >
        <Trash2 size={14} aria-hidden />
      </button>
    </div>
  )
}
