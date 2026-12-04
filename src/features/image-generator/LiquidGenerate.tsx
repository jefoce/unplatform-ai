'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { half, radiusOf, RIM_INSET, shapePaths } from './liquid-shape'

const PANEL_SELECTOR = '[data-image-prompt-input], [data-tool-bar-input]'
const BUTTON_SELECTOR = '[data-landmark="generate-action"] button'
const LIQUID_GRADIENT_ID = 'liquid-fill-gradient'

interface LiquidGeometry {
  panelLeft: number
  panelTop: number
  panelWidth: number
  panelHeight: number
  buttonLeft: number
  buttonRight: number
  buttonBottom: number
  panelRadius: number
  buttonRadius: number
}

interface LiquidPaint {
  shape: SVGSVGElement
  fill: SVGPathElement
  rim: SVGPathElement
  surfaceEnd: SVGStopElement
  blend: HTMLDivElement
}

interface LiquidRefs {
  frame: HTMLDivElement | null
  shape: SVGSVGElement | null
  fill: SVGPathElement | null
  rim: SVGPathElement | null
  surfaceEnd: SVGStopElement | null
  blend: HTMLDivElement | null
  panel: Element | null | undefined
  button: Element | null | undefined
}

interface LiquidReady extends LiquidPaint {
  frame: HTMLDivElement
  panel: Element
  button: Element
}

function hasLiquidRefs(refs: LiquidRefs): refs is LiquidReady {
  return (
    !isNil(refs.frame) &&
    !isNil(refs.shape) &&
    !isNil(refs.fill) &&
    !isNil(refs.rim) &&
    !isNil(refs.surfaceEnd) &&
    !isNil(refs.blend) &&
    !isNil(refs.panel) &&
    !isNil(refs.button)
  )
}

interface MeasureLiquidParams {
  frame: HTMLElement
  panel: Element
  button: Element
}

function measureLiquid(params: MeasureLiquidParams): LiquidGeometry | null {
  const { frame, panel, button } = params
  const frameBox = frame.getBoundingClientRect()
  const panelBox = panel.getBoundingClientRect()
  const buttonBox = button.getBoundingClientRect()
  const panelWidth = half(panelBox.width)
  const panelHeight = half(panelBox.height)
  const buttonBottom = half(buttonBox.bottom - panelBox.top)

  if (panelWidth <= 0 || panelHeight <= 0 || buttonBottom <= 0) {
    return null
  }

  return {
    panelLeft: half(panelBox.left - frameBox.left),
    panelTop: half(panelBox.top - frameBox.top),
    panelWidth,
    panelHeight,
    buttonLeft: half(buttonBox.left - panelBox.left),
    buttonRight: half(buttonBox.right - panelBox.left),
    buttonBottom,
    panelRadius: half(radiusOf(getComputedStyle(panel).borderTopLeftRadius)),
    buttonRadius: half(radiusOf(getComputedStyle(button).borderTopLeftRadius)),
  }
}

function paintLiquid(paint: LiquidPaint, geometry: LiquidGeometry): void {
  const paths = shapePaths({ ...geometry, inset: RIM_INSET })
  const { shape } = paint
  const bounds = paths.bounds
  const left = half(geometry.panelLeft + bounds.left)
  const top = half(geometry.panelTop + bounds.top)

  shape.style.left = `${String(left)}px`
  shape.style.top = `${String(top)}px`
  shape.style.width = `${String(bounds.width)}px`
  shape.style.height = `${String(bounds.height)}px`
  shape.setAttribute('viewBox', `0 0 ${String(bounds.width)} ${String(bounds.height)}`)
  shape.dataset.liquidRadius = String(paths.radii.panelTopLeft)
  shape.dataset.liquidPanelRadius = String(paths.radii.panelTopLeft)
  shape.dataset.liquidButtonRadius = String(paths.radii.buttonBottomRight)
  shape.dataset.liquidInset = String(RIM_INSET)

  paint.fill.setAttribute('d', paths.fill)
  paint.rim.setAttribute('d', paths.fill)
  paint.surfaceEnd.setAttribute('offset', `${String(paths.surfaceEnd * 100)}%`)

  paint.blend.style.left = `${String(left)}px`
  paint.blend.style.top = `${String(top)}px`
  paint.blend.style.width = `${String(bounds.width)}px`
  paint.blend.style.height = `${String(bounds.height)}px`
  paint.blend.style.clipPath = `path("${paths.fill}")`
}

/**
 * Draws one fill and one rim behind the prompt field and the generate button,
 * with the neutral blend laid along the panel bottom edge.
 */
function useLiquidDraw() {
  const frameRef = useRef<HTMLDivElement>(null)
  const shapeRef = useRef<SVGSVGElement>(null)
  const fillRef = useRef<SVGPathElement>(null)
  const rimRef = useRef<SVGPathElement>(null)
  const surfaceEndRef = useRef<SVGStopElement>(null)
  const blendRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = frameRef.current?.parentElement

    const refs: LiquidRefs = {
      frame: frameRef.current,
      shape: shapeRef.current,
      fill: fillRef.current,
      rim: rimRef.current,
      surfaceEnd: surfaceEndRef.current,
      blend: blendRef.current,
      panel: container?.querySelector(PANEL_SELECTOR),
      button: container?.querySelector(BUTTON_SELECTOR),
    }

    if (!hasLiquidRefs(refs)) {
      return
    }

    const { frame, shape, fill, rim, surfaceEnd, blend, panel, button } = refs

    frame.style.setProperty('--liquid-tone', 'var(--color-fg-3)')
    frame.style.setProperty('--liquid-rim', 'var(--color-line-strong)')

    const paint: LiquidPaint = { shape, fill, rim, surfaceEnd, blend }
    let lastKey = ''
    let frameId = 0

    const draw = (): void => {
      const geometry = measureLiquid({ frame, panel, button })

      if (isNil(geometry)) {
        return
      }

      const key = JSON.stringify(geometry)

      if (key === lastKey) {
        return
      }

      lastKey = key
      paintLiquid(paint, geometry)
    }

    const schedule = (): void => {
      if (frameId !== 0) {
        return
      }

      frameId = requestAnimationFrame(() => {
        frameId = 0
        draw()
      })
    }

    draw()

    const observer = new ResizeObserver(schedule)

    observer.observe(panel)
    observer.observe(button)

    return () => {
      cancelAnimationFrame(frameId)
      observer.disconnect()
    }
  }, [])

  return {
    frameRef,
    shapeRef,
    fillRef,
    rimRef,
    surfaceEndRef,
    blendRef,
  }
}

export function LiquidGenerate() {
  const { frameRef, shapeRef, fillRef, rimRef, surfaceEndRef, blendRef } = useLiquidDraw()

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
            <stop offset="0%" stopColor="transparent" />
            <stop ref={surfaceEndRef} offset="0%" stopColor="transparent" />
            <stop offset="100%" stopColor="transparent" />
          </linearGradient>
        </defs>
        <path ref={fillRef} className="liquid-fill" />
        <path ref={rimRef} className="liquid-rim" fill="none" strokeWidth={1} />
      </svg>
      <div ref={blendRef} className="absolute overflow-hidden">
        <div data-liquid-blend className="absolute inset-0 liquid-blend" />
      </div>
    </div>
  )
}
