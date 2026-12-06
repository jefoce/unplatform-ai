'use client'

import { type MouseEvent, useState } from 'react'
import { isNil } from 'lodash-es'

import type { MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import { MaskAreaBadge } from './mask-area-badge'
import type { MaskPoint } from './mask-area-geometry'
import type { MaskAreaItem } from './mask-area-model'
import { MaskAreaPopover } from './mask-area-popover'
import { useAreaBrushDrag } from './use-area-brush-drag'

interface BrushViewProps {
  area: MaskAreaItem
  number: number
  src: string | null
  label: string | null
  centroid: MaskPoint
  isSelected: boolean
  width: number
  height: number
  versions: MaskAreaVersion[]
  onSelect: (id: string) => void
  onMoveArea: (id: string, shift: MaskPoint) => void
  onSetShape: (id: string, shape: MaskAreaShape) => void
  onSetVersion: (id: string, versionId: string) => void
  onDelete: (id: string) => void
  onOutline: (rect: MaskAreaRect | null) => void
}

interface MaskAreaVersion {
  id: string
  label: string
}

/**
 * Number badge at the centroid of a brush area, with a small ref thumb.
 */
export function MaskAreaBrush(props: BrushViewProps) {
  const { area, src, label, centroid } = props
  const [isOpen, setIsOpen] = useState(false)

  const drag = useAreaBrushDrag({
    areaId: area.id,
    mask: area.mask,
    rect: area.rect,
    width: props.width,
    height: props.height,
    onSelect: props.onSelect,
    onMoveArea: props.onMoveArea,
    onOutline: props.onOutline,
  })

  const offset = drag.liveOffset
  const left = (centroid.x + (offset?.x ?? 0)) * 100
  const top = (centroid.y + (offset?.y ?? 0)) * 100

  const handleSelect = () => {
    props.onSelect(area.id)
  }

  const handleOpenChange = (isNextOpen: boolean) => {
    setIsOpen(isNextOpen)
    props.onSelect(area.id)
  }

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    handleSelect()
  }

  const handleOpen = () => {
    handleSelect()
    setIsOpen(true)
  }

  return (
    <div
      data-mask-area-brush
      data-area-id={area.id}
      className="pointer-events-auto absolute z-20 -translate-1/2"
      style={{
        left: `${String(left)}%`,
        top: `${String(top)}%`,
      }}
    >
      <Popover open={isOpen} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Area ${String(props.number)} options`}
            onClick={handleClick}
            onDoubleClick={handleOpen}
            onPointerDown={drag.onPointerDown}
            onPointerMove={drag.onPointerMove}
            onPointerUp={drag.onPointerUp}
            onPointerCancel={drag.onPointerUp}
            className="flex cursor-grab touch-none items-center gap-1 rounded-full"
          >
            {!isNil(src) && (
              // eslint-disable-next-line @next/next/no-img-element -- thumb is sized by the server
              <img
                src={src}
                alt={label ?? ''}
                draggable={false}
                className="size-7 rounded-full border border-accent object-cover"
              />
            )}
            <MaskAreaBadge number={props.number} isSelected={props.isSelected} />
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
    </div>
  )
}
