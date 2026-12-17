'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'

import type { MaskAreaRect } from '@/core/mask/areas'
import { cn } from '@/lib/cn'
import { Popover, PopoverAnchor, PopoverContent } from '@/ui/Popover'

import { MaskAreaControls } from './mask-area-controls'
import { type MaskPoint } from './mask-area-geometry'
import type { MaskAreaActions, MaskAreaItem, MaskAreaSize } from './mask-area-model'
import { MASK_AREA_PILL_CLASSES, maskAreaPillStyle } from './mask-area-pill'
import { MaskAreaPopover } from './mask-area-popover'
import { useAreaBrushDrag } from './use-area-brush-drag'

interface BrushViewProps {
  area: MaskAreaItem
  number: number
  src: string | null
  label: string | null
  bounds: MaskAreaRect
  isSelected: boolean
  size: MaskAreaSize
  promptMaxChars: number | null
  actions: MaskAreaActions
  onSelect: (id: string) => void
  onMoveArea: (id: string, shift: MaskPoint) => void
  onOutline: (rect: MaskAreaRect | null) => void
}

/**
 * Move and text controls at the top-left of a brush area's mask bounds, with a
 * small ref thumb.
 */
export function MaskAreaBrush(props: BrushViewProps) {
  const { area, src, label, bounds } = props
  const [isOpen, setIsOpen] = useState(false)

  const drag = useAreaBrushDrag({
    areaId: area.id,
    mask: area.mask,
    rect: area.rect,
    width: props.size.width,
    height: props.size.height,
    onSelect: props.onSelect,
    onMoveArea: props.onMoveArea,
    onOutline: props.onOutline,
  })

  const offset = drag.liveOffset

  const pillStyle = maskAreaPillStyle({
    x: bounds.x + (offset?.x ?? 0),
    y: bounds.y + (offset?.y ?? 0),
    w: bounds.w,
    h: bounds.h,
  })

  const handleOpenChange = (isNextOpen: boolean) => {
    setIsOpen(isNextOpen)
    props.onSelect(area.id)
  }

  const handleOpen = () => {
    props.onSelect(area.id)
    setIsOpen(true)
  }

  return (
    <div
      data-mask-area-brush
      data-area-id={area.id}
      className={cn(MASK_AREA_PILL_CLASSES, 'flex items-center gap-1')}
      style={pillStyle}
    >
      <Popover open={isOpen} onOpenChange={handleOpenChange}>
        <PopoverAnchor asChild>
          <div className="flex items-center gap-1">
            {!isNil(src) && (
              // eslint-disable-next-line @next/next/no-img-element -- thumb is sized by the server
              <img
                src={src}
                alt={label ?? ''}
                draggable={false}
                className="size-7 rounded-full border border-accent object-cover"
              />
            )}
            <MaskAreaControls
              area={area}
              number={props.number}
              isSelected={props.isSelected}
              promptMaxChars={props.promptMaxChars}
              onSetPrompt={props.actions.onSetPrompt}
              onOpenOptions={handleOpen}
              onPointerDown={drag.onPointerDown}
              onPointerMove={drag.onPointerMove}
              onPointerUp={drag.onPointerUp}
              onPointerCancel={drag.onPointerUp}
            />
          </div>
        </PopoverAnchor>
        <PopoverContent align="start" className="w-60">
          <MaskAreaPopover
            area={area}
            versions={props.actions.versions}
            onSetShape={props.actions.onSetShape}
            onSetVersion={props.actions.onSetVersion}
            onDelete={props.actions.onDelete}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}
