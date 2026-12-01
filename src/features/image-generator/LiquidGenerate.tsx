'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { FILLET_MAX, FILLET_MIN, half, radiusOf, shapePaths, TOP_RADIUS_MAX } from './liquid-shape'

interface LiquidGenerateProps {
  isEnabled: boolean
}

const PANEL_SELECTOR = '[data-image-prompt-input], [data-tool-bar-input]'
const BUTTON_SELECTOR = '[data-landmark="generate-action"] button'
const LIQUID_GRADIENT_ID = 'liquid-fill-gradient'

interface LiquidGeometry {
  left: number
  top: number
  width: number
  panelHeight: number
  buttonLeft: number
  buttonTop: number
  buttonBottom: number
  radius: number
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
  blend: HTMLDivElement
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

  const radius = Math.min(
    TOP_RADIUS_MAX,
    radiusOf(getComputedStyle(panel).borderTopLeftRadius),
    width / 2,
    panelHeight / 2,
    buttonWidth / 2,
    buttonHeight / 2,
  )

  return {
    left: half(panelBox.left - frameBox.left),
    top: half(panelBox.top - frameBox.top),
    width,
    panelHeight,
    buttonLeft: half(buttonBox.left - panelBox.left),
    buttonTop: half(buttonBox.top - panelBox.top),
    buttonBottom,
    radius: half(radius),
    fillet: half(
      Math.max(FILLET_MIN, Math.min(FILLET_MAX, buttonLeft / 2, buttonBottom - panelHeight)),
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
  shape.dataset.liquidRadius = String(paths.radii.bottomLeft)

  paint.fill.setAttribute('d', paths.fill)
  paint.rim.setAttribute('d', paths.fill)
  paint.surfaceEnd.setAttribute('offset', `${String(paths.surfaceEnd * 100)}%`)
  paint.accentStart.setAttribute('offset', `${String(paths.accentStart * 100)}%`)

  paint.blend.style.left = `${String(geometry.left)}px`
  paint.blend.style.top = `${String(geometry.top)}px`
  paint.blend.style.width = `${String(geometry.width)}px`
  paint.blend.style.height = `${String(geometry.buttonBottom)}px`
  paint.blend.style.clipPath = `path("${paths.fill}")`
  paint.blend.toggleAttribute('data-liquid-disabled', geometry.isDisabled)
}

/**
 * Draws one fill and one rim behind the prompt field and the generate button,
 * with the accent blend laid along the panel bottom edge.
 */
function useLiquidDraw(isEnabled: boolean) {
  const frameRef = useRef<HTMLDivElement>(null)
  const shapeRef = useRef<SVGSVGElement>(null)
  const fillRef = useRef<SVGPathElement>(null)
  const rimRef = useRef<SVGPathElement>(null)
  const surfaceEndRef = useRef<SVGStopElement>(null)
  const accentStartRef = useRef<SVGStopElement>(null)
  const blendRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const frame = frameRef.current
    const shape = shapeRef.current
    const fill = fillRef.current
    const rim = rimRef.current
    const surfaceEnd = surfaceEndRef.current
    const accentStart = accentStartRef.current
    const blend = blendRef.current
    const container = frame?.parentElement

    if (
      isNil(frame) ||
      isNil(container) ||
      isNil(shape) ||
      isNil(fill) ||
      isNil(rim) ||
      isNil(surfaceEnd) ||
      isNil(accentStart) ||
      isNil(blend)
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
      blend,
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

  return {
    frameRef,
    shapeRef,
    fillRef,
    rimRef,
    surfaceEndRef,
    accentStartRef,
    blendRef,
  }
}

export function LiquidGenerate(props: LiquidGenerateProps) {
  const { isEnabled } = props

  const { frameRef, shapeRef, fillRef, rimRef, surfaceEndRef, accentStartRef, blendRef } =
    useLiquidDraw(isEnabled)

  return (
    <div
      ref={frameRef}
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10"
      data-liquid-generate
    >
      <svg ref={shapeRef} className="absolute overflow-visible" data-liquid-shape>
        <defs>
          <linearGradient id={LIQUID_GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-glass)" />
            <stop ref={surfaceEndRef} offset="0%" stopColor="var(--color-glass)" />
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
      <div ref={blendRef} className="absolute overflow-hidden">
        <div data-liquid-blend className="absolute inset-x-0 bottom-0 h-11 liquid-blend" />
      </div>
    </div>
  )
}
