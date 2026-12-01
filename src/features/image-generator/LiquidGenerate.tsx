'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

interface LiquidGenerateProps {
  isEnabled: boolean
}

const PANEL_SELECTOR = '[data-image-prompt-input], [data-tool-bar-input]'
const BUTTON_SELECTOR = '[data-landmark="generate-action"] button'
const LIQUID_GRADIENT_ID = 'liquid-fill-gradient'
const FILLET_MIN = 16
const FILLET_MAX = 26
const BOTTOM_RADIUS = 12
const GLOW_REACH = 64
const TOP_RADIUS_MAX = 24
const HALF = 2

function half(value: number): number {
  return Math.round(value * HALF) / HALF
}

function radiusOf(value: string): number {
  const parsed = Number.parseFloat(value)

  if (Number.isFinite(parsed)) {
    return parsed
  }

  return 0
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

interface ShapeParams {
  width: number
  panelHeight: number
  buttonLeft: number
  buttonTop: number
  buttonBottom: number
  topRadius: number
  bottomRadius: number
  fillet: number
}

interface ShapePaths {
  fill: string
  surfaceEnd: number
  accentStart: number
}

/**
 * One silhouette: the prompt panel, a neck above the button and the button body.
 * The concave fillet joins the panel bottom to the button left edge.
 */
function shapePaths(params: ShapeParams): ShapePaths {
  const { width, panelHeight, buttonLeft, buttonBottom } = params
  const top = params.topRadius
  const bottom = params.bottomRadius
  const fillet = params.fillet
  const bottomLeft = Math.max(top, buttonLeft - fillet)

  const fill = [
    `M ${String(top)} 0`,
    `L ${String(width - top)} 0`,
    `Q ${String(width)} 0 ${String(width)} ${String(top)}`,
    `L ${String(width)} ${String(buttonBottom - bottom)}`,
    `Q ${String(width)} ${String(buttonBottom)} ${String(width - bottom)} ${String(buttonBottom)}`,
    `L ${String(buttonLeft + bottom)} ${String(buttonBottom)}`,
    `Q ${String(buttonLeft)} ${String(buttonBottom)} ${String(buttonLeft)} ${String(buttonBottom - bottom)}`,
    `L ${String(buttonLeft)} ${String(panelHeight + fillet)}`,
    `Q ${String(buttonLeft)} ${String(panelHeight)} ${String(buttonLeft - fillet)} ${String(panelHeight)}`,
    `L ${String(bottomLeft)} ${String(panelHeight)}`,
    `Q 0 ${String(panelHeight)} 0 ${String(panelHeight - top)}`,
    `L 0 ${String(top)}`,
    `Q 0 0 ${String(top)} 0`,
    'Z',
  ].join(' ')

  const surfaceEnd = clamp01(panelHeight / buttonBottom)
  const accentStart = clamp01(Math.max(params.buttonTop, panelHeight + 4) / buttonBottom)

  return { fill, surfaceEnd, accentStart }
}

interface LiquidGeometry {
  left: number
  top: number
  width: number
  panelHeight: number
  buttonLeft: number
  buttonTop: number
  buttonBottom: number
  glowTop: number
  buttonLeftAbs: number
  topRadius: number
  bottomRadius: number
  fillet: number
  isDisabled: boolean
}

interface LiquidPaint {
  frame: HTMLDivElement
  shape: SVGSVGElement
  fill: SVGPathElement
  rim: SVGPathElement
  surfaceEnd: SVGStopElement
  accentStart: SVGStopElement
  glow: HTMLSpanElement | null
}

function measureLiquid(frame: HTMLElement, container: HTMLElement): LiquidGeometry | null {
  const panel = container.querySelector(PANEL_SELECTOR)
  const button = container.querySelector(BUTTON_SELECTOR)

  if (isNil(panel) || isNil(button)) {
    return null
  }

  const frameBox = frame.getBoundingClientRect()
  const panelBox = panel.getBoundingClientRect()
  const buttonBox = button.getBoundingClientRect()
  const width = half(panelBox.width)
  const buttonBottom = half(buttonBox.bottom - panelBox.top)

  if (width <= 0 || buttonBottom <= 0) {
    return null
  }

  const panelHeight = half(panelBox.height)
  const buttonLeft = half(buttonBox.left - panelBox.left)
  const buttonWidth = Math.max(0, half(buttonBox.width))
  const buttonHeight = Math.max(0, half(buttonBox.height))

  const topRadius = Math.min(
    TOP_RADIUS_MAX,
    radiusOf(getComputedStyle(panel).borderTopLeftRadius),
    width / HALF,
    panelHeight / HALF,
  )

  return {
    left: half(panelBox.left - frameBox.left),
    top: half(panelBox.top - frameBox.top),
    width,
    panelHeight,
    buttonLeft,
    buttonTop: half(buttonBox.top - panelBox.top),
    buttonBottom,
    glowTop: half(buttonBox.top - frameBox.top),
    buttonLeftAbs: half(buttonBox.left - frameBox.left),
    topRadius: half(topRadius),
    bottomRadius: half(Math.min(BOTTOM_RADIUS, buttonWidth / HALF, buttonHeight / HALF)),
    fillet: half(
      Math.max(FILLET_MIN, Math.min(FILLET_MAX, buttonLeft / HALF, buttonBottom - panelHeight)),
    ),
    isDisabled: button.matches(':disabled'),
  }
}

function paintLiquid(paint: LiquidPaint, geometry: LiquidGeometry): void {
  const paths = shapePaths(geometry)
  const { frame, shape } = paint
  const accent = geometry.isDisabled ? 'var(--color-disabled-surface)' : 'var(--color-accent)'
  const rimColor = geometry.isDisabled ? 'var(--color-line)' : 'var(--color-line-strong)'

  frame.style.setProperty('--liquid-accent', accent)
  frame.style.setProperty('--liquid-rim', rimColor)

  shape.style.left = `${String(geometry.left)}px`
  shape.style.top = `${String(geometry.top)}px`
  shape.style.width = `${String(geometry.width)}px`
  shape.style.height = `${String(geometry.buttonBottom)}px`
  shape.setAttribute('viewBox', `0 0 ${String(geometry.width)} ${String(geometry.buttonBottom)}`)

  paint.fill.setAttribute('d', paths.fill)
  paint.rim.setAttribute('d', paths.fill)
  paint.surfaceEnd.setAttribute('offset', `${String(paths.surfaceEnd * 100)}%`)
  paint.accentStart.setAttribute('offset', `${String(paths.accentStart * 100)}%`)

  if (!isNil(paint.glow)) {
    paint.glow.style.left = `${String(geometry.buttonLeftAbs - GLOW_REACH)}px`
    paint.glow.style.top = `${String(geometry.glowTop - GLOW_REACH)}px`
  }
}

/**
 * Draws one fill and one rim behind the prompt field and the generate button,
 * the accent rising through the neck and the concave fillet into the panel.
 */
function useLiquidDraw(isEnabled: boolean) {
  const frameRef = useRef<HTMLDivElement>(null)
  const shapeRef = useRef<SVGSVGElement>(null)
  const fillRef = useRef<SVGPathElement>(null)
  const rimRef = useRef<SVGPathElement>(null)
  const glowRef = useRef<HTMLSpanElement>(null)
  const surfaceEndRef = useRef<SVGStopElement>(null)
  const accentStartRef = useRef<SVGStopElement>(null)

  useEffect(() => {
    const frame = frameRef.current
    const shape = shapeRef.current
    const fill = fillRef.current
    const rim = rimRef.current
    const surfaceEnd = surfaceEndRef.current
    const accentStart = accentStartRef.current
    const container = frame?.parentElement

    if (
      isNil(frame) ||
      isNil(container) ||
      isNil(shape) ||
      isNil(fill) ||
      isNil(rim) ||
      isNil(surfaceEnd) ||
      isNil(accentStart)
    ) {
      return
    }

    const paint: LiquidPaint = {
      frame,
      shape,
      fill,
      rim,
      surfaceEnd,
      accentStart,
      glow: glowRef.current,
    }

    const draw = (): void => {
      const geometry = measureLiquid(frame, container)

      if (!isNil(geometry)) {
        paintLiquid(paint, geometry)
      }
    }

    draw()

    const observer = new ResizeObserver(draw)

    observer.observe(container)

    return () => {
      observer.disconnect()
    }
  }, [isEnabled])

  return { frameRef, shapeRef, fillRef, rimRef, glowRef, surfaceEndRef, accentStartRef }
}

export function LiquidGenerate(props: LiquidGenerateProps) {
  const { isEnabled } = props

  const { frameRef, shapeRef, fillRef, rimRef, glowRef, surfaceEndRef, accentStartRef } =
    useLiquidDraw(isEnabled)

  return (
    <div
      ref={frameRef}
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10"
      data-liquid-generate
    >
      {isEnabled && (
        <span
          ref={glowRef}
          className="pointer-events-none absolute size-32 rounded-full liquid-glow"
        />
      )}
      <svg ref={shapeRef} className="absolute overflow-visible" data-liquid-shape>
        <defs>
          <linearGradient id={LIQUID_GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-surface)" />
            <stop ref={surfaceEndRef} offset="0%" stopColor="var(--color-surface)" />
            <stop
              ref={accentStartRef}
              offset="100%"
              stopColor="var(--liquid-accent, var(--color-accent))"
            />
          </linearGradient>
        </defs>
        <path ref={fillRef} className="liquid-fill" />
        <path ref={rimRef} className="liquid-rim" fill="none" strokeWidth={1} />
      </svg>
    </div>
  )
}
