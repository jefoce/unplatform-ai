'use client'

import { Unlink } from 'lucide-react'
import type { MouseEvent } from 'react'

import type { UploadItem } from '@/core/schemas/upload-item'
import { LinkedVersionChip } from '@/features/media-picker/references/LinkedVersionChip'
import type { MaskRefItem } from '@/features/shared/mask-refs-store'

interface MaskLayerReferenceProps {
  reference: MaskRefItem
  number: number
  onRemove: (refId: string) => void
  onReplaceVersion: (refId: string, item: UploadItem) => void
}

/**
 * Reference thumb, version chip and the remove-reference control of one layer.
 */
export function MaskLayerReference(props: MaskLayerReferenceProps) {
  const { reference, number } = props

  const handleRemove = (event: MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation()
    props.onRemove(reference.id)
  }

  const handleReplace = (item: UploadItem): void => {
    props.onReplaceVersion(reference.id, item)
  }

  return (
    <span className="flex shrink-0 items-center gap-1">
      <span className="relative flex size-7 items-center justify-center overflow-hidden rounded-chip bg-surface-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- upload thumb from /api/media */}
        <img src={reference.src} alt="" className="size-7 object-cover" data-mask-layer-ref />
        <LinkedVersionChip upload={reference.upload} onReplace={handleReplace} />
      </span>
      <button
        type="button"
        aria-label={`Remove reference from layer ${String(number)}`}
        title="Remove reference"
        onClick={handleRemove}
        className="flex size-7 shrink-0 items-center justify-center rounded-chip text-fg-3 hover:bg-hover-strong"
      >
        <Unlink size={13} aria-hidden />
      </button>
    </span>
  )
}
