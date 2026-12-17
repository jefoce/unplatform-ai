'use client'

import { useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import type { MaskAreaRect } from '@/core/mask/areas'
import { cn } from '@/lib/cn'
import { Popover, PopoverAnchor, PopoverContent } from '@/ui/Popover'

import { MaskAreaControls } from './mask-area-controls'
import { MaskAreaHandles } from './mask-area-handles'
import type { MaskAreaActions, MaskAreaItem, MaskAreaSize } from './mask-area-model'
import { dragPillBounds, MASK_AREA_PILL_CLASSES, rectMaskAreaPillStyle } from './mask-area-pill'
import { MaskAreaPopover } from './mask-area-popover'
import { RectRefThumb } from './mask-area-rect-thumb'
import { useAreaRectDrag } from './use-area-rect-drag'

interface RectViewProps {
  area: MaskAreaItem
  bounds: MaskAreaRect
  number: number
  src: string | null
  refLabel: string | null
  isSelected: boolean
  size: MaskAreaSize
  promptMaxChars: number | null
  actions: MaskAreaActions
  onSelect: (id: string) => void
  onUpdateRect: (id: string, rect: MaskAreaRect) => void
  onOutline: (rect: MaskAreaRect | null) => void
}

const EMPTY_RECT: MaskAreaRect = { x: 0, y: 0, w: 0.01, h: 0.01 }

/**
 * Rect area with its reference thumb, move handle, text control, drag body and
 * eight handles.
 */
export function MaskAreaRectView(props: RectViewProps) {
  const { area, src, refLabel } = props
  const layerRef = useRef<HTMLDivElement>(null)
  const canOpenRef = useRef(false)
  const [isOpen, setIsOpen] = useState(false)

  const drag = useAreaRectDrag({
    area,
    width: props.size.width,
    height: props.size.height,
    layerRef,
    onSelect: props.onSelect,
    onUpdateRect: props.onUpdateRect,
    onOutline: props.onOutline,
  })

  const handleOpenChange = (isOpenNext: boolean) => {
    if (isOpenNext && !canOpenRef.current) {
      return
    }

    canOpenRef.current = false
    setIsOpen(isOpenNext)
  }

  const handleOpen = () => {
    canOpenRef.current = true
    props.onSelect(area.id)
    setIsOpen(true)
  }

  const rect = drag.liveRect ?? area.rect ?? EMPTY_RECT
  const bounds = dragPillBounds({ bounds: props.bounds, from: area.rect, to: drag.liveRect })
  const pillStyle = rectMaskAreaPillStyle({ bounds, rect })
  // No reference means no resize handles.
  const hasRef = !isNil(area.refId)

  return (
    <div
      ref={layerRef}
      data-mask-area-rect
      data-area-id={area.id}
      onPointerMove={drag.onPointerMove}
      onPointerUp={drag.onPointerUp}
      onPointerCancel={drag.onPointerUp}
      className={cn('pointer-events-none absolute', props.isSelected && 'z-10')}
      style={{
        left: `${String(rect.x * 100)}%`,
        top: `${String(rect.y * 100)}%`,
        width: `${String(rect.w * 100)}%`,
        height: `${String(rect.h * 100)}%`,
      }}
    >
      {hasRef && <RectRefThumb src={src} refLabel={refLabel} />}

      <Popover open={isOpen} onOpenChange={handleOpenChange}>
        <PopoverAnchor asChild>
          <div className={MASK_AREA_PILL_CLASSES} style={pillStyle}>
            <MaskAreaControls
              area={area}
              number={props.number}
              isSelected={props.isSelected}
              promptMaxChars={props.promptMaxChars}
              onSetPrompt={props.actions.onSetPrompt}
              onOpenOptions={handleOpen}
              onPointerDown={drag.onPointerDown}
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

      {hasRef && <MaskAreaHandles onPointerDown={drag.onPointerDown} />}
    </div>
  )
}
