'use client'

import { type RefObject, useEffect, useState } from 'react'
import { isNil } from 'lodash-es'

import { brushRingOf } from './mask-stage-math'

interface MaskBrushCursorProps {
  radius: number
  displayScale: number | null
  scale: number
  stageRef?: RefObject<HTMLDivElement | null>
  isVisible: boolean
}

interface CursorPosition {
  left: number
  top: number
}

interface StageSize {
  width: number
  height: number
}

interface PointerTrack {
  position: CursorPosition | null
  size: StageSize | null
  isOverControls: boolean
}

const ZERO_POSITION: CursorPosition = { left: 0, top: 0 }
const AREA_CONTROLS = '[data-mask-area-controls]'

interface CursorScaleParams {
  displayScale: number | null
  isVisible: boolean
  isOverControls: boolean
}

function isOverAreaControls(target: EventTarget | null): boolean {
  return target instanceof Element && !isNil(target.closest(AREA_CONTROLS))
}

/**
 * Display scale while the ring is shown, null while it is hidden.
 */
function cursorDisplayScale(params: CursorScaleParams): number | null {
  if (isNil(params.displayScale)) {
    return null
  }

  if (!params.isVisible || params.isOverControls) {
    return null
  }

  return params.displayScale
}

/**
 * Tracks the pointer in stage pixels and the stage size while it is mounted.
 */
function usePointerTrack(stageRef: RefObject<HTMLDivElement | null> | undefined): PointerTrack {
  const [position, setPosition] = useState<CursorPosition | null>(null)
  const [size, setSize] = useState<StageSize | null>(null)
  const [isOverControls, setIsOverControls] = useState(false)

  useEffect(() => {
    const stage = stageRef?.current

    if (isNil(stage)) {
      return
    }

    const measure = () => {
      const rect = stage.getBoundingClientRect()

      setSize({ width: rect.width, height: rect.height })
    }

    measure()

    let observer: ResizeObserver | null = null

    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure)
      observer.observe(stage)
    }

    const handleMove = (event: PointerEvent) => {
      const rect = stage.getBoundingClientRect()

      setPosition({ left: event.clientX - rect.left, top: event.clientY - rect.top })
      setIsOverControls(isOverAreaControls(event.target))
    }

    const handleLeave = () => {
      setPosition(null)
      setIsOverControls(false)
    }

    stage.addEventListener('pointermove', handleMove)
    stage.addEventListener('pointerleave', handleLeave)

    return () => {
      observer?.disconnect()
      stage.removeEventListener('pointermove', handleMove)
      stage.removeEventListener('pointerleave', handleLeave)
    }
  }, [stageRef])

  return { position, size, isOverControls }
}

/**
 * Brush outline drawn in screen space at the pointer.
 * Stays on the pointer while the stage zooms and pans underneath it.
 */
export function MaskBrushCursor(props: MaskBrushCursorProps) {
  const { radius, displayScale, scale, stageRef, isVisible } = props
  const { position, size, isOverControls } = usePointerTrack(stageRef)

  const shownScale = cursorDisplayScale({ displayScale, isVisible, isOverControls })

  if (isNil(shownScale)) {
    return null
  }

  const ring = brushRingOf({
    radius,
    displayScale: shownScale,
    zoomScale: scale,
    stageWidth: size?.width ?? 0,
    stageHeight: size?.height ?? 0,
  })

  const isPlaced = !isNil(position)
  const offset = isPlaced ? position : ZERO_POSITION
  const opacity = isPlaced ? 1 : 0

  return (
    <div
      data-mask-brush-cursor
      aria-hidden
      className="pointer-events-none absolute z-20 -translate-1/2 rounded-full border border-accent"
      style={{
        left: offset.left,
        top: offset.top,
        width: ring.diameter,
        height: ring.diameter,
        opacity,
      }}
    >
      {ring.isCrosshair && (
        <>
          <span className="absolute top-1/2 left-0 h-px w-full -translate-y-1/2 bg-accent" />
          <span className="absolute top-0 left-1/2 h-full w-px -translate-x-1/2 bg-accent" />
        </>
      )}
    </div>
  )
}
