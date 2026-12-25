'use client'

import { useRef } from 'react'

import type { ClipMask } from '@/core/editor/clip-mask'
import { cn } from '@/lib/cn'

import { STAGE_CORNERS } from './editor-classes'
import { GuideLines } from './GuideLines'
import { CIRCLE_REACH, useMaskDrag } from './use-mask-drag'

interface MaskFrameProps {
  mask: ClipMask

  /** Turn of the clip in degrees. */
  clipTurn: number
}

/** Frame of the mask inside the frame of its clip. Split and band are open to the sides. */
export function MaskFrame(props: MaskFrameProps) {
  const { mask, clipTurn } = props
  const frameRef = useRef<HTMLDivElement>(null)
  const { handleMove, handleResize, guides } = useMaskDrag({ frameRef, clipTurn })
  const isClosed = mask.shape === 'rectangle' || mask.shape === 'ellipse'
  const isCircle = mask.shape === 'ellipse'
  const radius = isCircle ? '50%' : undefined
  const reach = isCircle ? CIRCLE_REACH : 1
  const isSplit = mask.shape === 'split'

  return (
    <>
      <GuideLines lines={guides} />
      <div
        ref={frameRef}
        data-mask-frame
        onPointerDown={handleMove}
        className="absolute -translate-1/2 cursor-move touch-none border-2 border-fg"
        style={{
          left: `${mask.x * 100}%`,
          top: `${mask.y * 100}%`,
          width: `${mask.width * 100}%`,
          height: `${mask.height * 100}%`,
          rotate: `${mask.turn}deg`,
          borderRadius: radius,
        }}
      >
        {isSplit && (
          <span className="absolute -inset-x-full top-1/2 h-0.5 -translate-y-1/2 bg-fg" />
        )}
        {isClosed &&
          STAGE_CORNERS.map((corner) => {
            return (
              <span
                key={corner.id}
                data-mask-handle={corner.id}
                onPointerDown={handleResize}
                className={cn(
                  'absolute size-2.5 -translate-1/2 rounded-full border border-accent bg-fg',
                  corner.cursor,
                )}
                style={{
                  left: `${50 + (corner.x - 0.5) * reach * 100}%`,
                  top: `${50 + (corner.y - 0.5) * reach * 100}%`,
                }}
              />
            )
          })}
      </div>
    </>
  )
}
