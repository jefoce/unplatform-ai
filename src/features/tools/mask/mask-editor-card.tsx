'use client'

import { X } from 'lucide-react'

import { cn } from '@/lib/cn'
import { RetryImage } from '@/ui/RetryImage'
import { Tooltip } from '@/ui/Tooltip'

interface MaskEditorCardProps {
  src: string
  label: string
  count: number
  max: number
  canRemove: boolean
  onRemove: () => void
}

/**
 * Area 4 of the editor: the primary image with its mask count and remove control.
 */
export function MaskEditorCard(props: MaskEditorCardProps) {
  const { src, label, count, max, canRemove } = props

  const removeClass = cn(
    'flex size-5 items-center justify-center rounded-md border border-line bg-surface-2 text-fg',
    !canRemove && 'cursor-not-allowed opacity-40',
  )

  return (
    <div data-mask-editor-card className="flex flex-col gap-2">
      <div className="relative aspect-video overflow-hidden rounded-xl bg-surface-2 ring-1 ring-line-strong">
        <RetryImage src={src} alt="" draggable={false} className="size-full object-cover" />

        <span className="pointer-events-none absolute right-1.5 bottom-1.5 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 backdrop-blur-sm linux:bg-solid-overlay">
          <span className="text-xxs font-semibold tracking-wide text-accent">2x</span>
          <span className="text-xxs font-semibold tracking-wide text-accent">MASK</span>
        </span>
      </div>

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xxs tracking-wide text-fg-3 uppercase">Mask primary</p>
          <p className="truncate text-sm font-medium text-fg">{label}</p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <span data-mask-count className="text-xxs text-fg-2 tabular-nums">
            {`${String(count)}/${String(max)}`}
          </span>

          <Tooltip content="Remove mask and its refs">
            <button
              type="button"
              aria-label="Remove mask"
              aria-disabled={!canRemove}
              onClick={props.onRemove}
              className={removeClass}
            >
              <X size={10} aria-hidden />
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  )
}
