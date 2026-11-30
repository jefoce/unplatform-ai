'use client'

import { type MouseEvent, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import type { MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import { cn } from '@/lib/cn'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import { MaskAreaBadge } from './mask-area-badge'
import { MaskAreaHandles } from './mask-area-handles'
import type { MaskAreaItem } from './mask-area-model'
import { MaskAreaPopover } from './mask-area-popover'
import { useAreaRectDrag } from './use-area-rect-drag'

interface RectViewProps {
  area: MaskAreaItem
  number: number
  src: string | null
  refLabel: string | null
  isSelected: boolean
  versions: MaskAreaVersion[]
  onSelect: (id: string) => void
  onUpdateRect: (id: string, rect: MaskAreaRect) => void
  onSetShape: (id: string, shape: MaskAreaShape) => void
  onSetVersion: (id: string, versionId: string) => void
  onDelete: (id: string) => void
}

export interface MaskAreaVersion {
  id: string
  label: string
}

const EMPTY_RECT: MaskAreaRect = { x: 0, y: 0, w: 0.01, h: 0.01 }

function handleClick(event: MouseEvent<HTMLButtonElement>): void {
  event.preventDefault()
}

/**
 * Rect area with its reference thumb, number badge, drag body and eight handles.
 */
export function MaskAreaRectView(props: RectViewProps) {
  const { area, src, refLabel } = props
  const layerRef = useRef<HTMLDivElement>(null)
  const [isOpen, setIsOpen] = useState(false)

  const drag = useAreaRectDrag({
    areaId: area.id,
    rect: area.rect,
    layerRef,
    onSelect: props.onSelect,
    onUpdateRect: props.onUpdateRect,
  })

  const handleOpenChange = (isOpenNext: boolean) => {
    setIsOpen(isOpenNext)
  }

  const handleOpen = () => {
    props.onSelect(area.id)
    setIsOpen(true)
  }

  const rect = drag.liveRect ?? area.rect ?? EMPTY_RECT

  return (
    <div
      ref={layerRef}
      data-mask-area-rect
      data-area-id={area.id}
      onPointerDown={drag.onPointerDown}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      onPointerCancel={drag.onPointerUp}
      className={cn(
        'pointer-events-auto absolute cursor-move touch-none',
        props.isSelected && 'z-10',
      )}
      style={{
        left: `${String(rect.x * 100)}%`,
        top: `${String(rect.y * 100)}%`,
        width: `${String(rect.w * 100)}%`,
        height: `${String(rect.h * 100)}%`,
      }}
    >
      <Popover open={isOpen} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Area ${String(props.number)} options`}
            onClick={handleClick}
            onDoubleClick={handleOpen}
            className="absolute inset-0 size-full overflow-hidden rounded-md border-[1.5px] border-accent bg-page-2/20"
          >
            {!isNil(src) && (
              // Sized by the server, matching the canvas thumb.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={src}
                alt={refLabel ?? ''}
                draggable={false}
                className="size-full scale-70 object-cover"
              />
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-60">
          <MaskAreaPopover
            area={area}
            versions={props.versions}
            onSetShape={props.onSetShape}
            onSetVersion={props.onSetVersion}
            onDelete={props.onDelete}
          />
        </PopoverContent>
      </Popover>

      <span data-mask-area-badge className="pointer-events-none absolute top-1 left-1 z-20">
        <MaskAreaBadge number={props.number} isSelected={props.isSelected} />
      </span>

      <MaskAreaHandles onPointerDown={drag.onPointerDown} />
    </div>
  )
}
