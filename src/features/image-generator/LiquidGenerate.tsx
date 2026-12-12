'use client'

import { useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

import { half, radiusOf, shapePaths } from './liquid-shape'

const PANEL_SELECTOR = '[data-landmark="prompt-bar-body"]'
const FIELD_SELECTOR = '[data-image-prompt-input], [data-tool-bar-input]'
const BUTTON_SELECTOR = '[data-landmark="generate-action"] button'
const BACKDROP_SELECTOR = '[data-liquid-backdrop]'
const LIQUID_GRADIENT_ID = 'liquid-fill-gradient'

interface PanelGeometry {
  panelWidth: number
  panelHeight: number
  buttonLeft: number
  buttonRight: number
  buttonTop: number
  buttonBottom: number
  panelRadius: number
  buttonRadius: number
  gap: number
  inset: number
}

interface LiquidGeometry {
  panelLeft: number
  panelTop: number
  body: PanelGeometry
  field: PanelGeometry | null
}

interface LiquidPaint {
  shape: SVGSVGElement
  fill: SVGPathElement
  rim: SVGPathElement
  surfaceEnd: SVGStopElement
  backdrop: HTMLElement
  field: HTMLElement | null
}

interface LiquidRefs {
  frame: HTMLDivElement | null
  shape: SVGSVGElement | null
  fill: SVGPathElement | null
  rim: SVGPathElement | null
  surfaceEnd: SVGStopElement | null
  panel: HTMLElement | null | undefined
  backdrop: HTMLElement | null | undefined
  field: HTMLElement | null | undefined
  button: Element | null | undefined
}

interface LiquidReady extends LiquidPaint {
  frame: HTMLDivElement
  panel: HTMLElement
  button: Element
}

function hasLiquidRefs(refs: LiquidRefs): refs is LiquidReady {
  return (
    !isNil(refs.frame) &&
    !isNil(refs.shape) &&
    !isNil(refs.fill) &&
    !isNil(refs.rim) &&
    !isNil(refs.surfaceEnd) &&
    !isNil(refs.panel) &&
    !isNil(refs.backdrop) &&
    !isNil(refs.button)
  )
}

function tokenNumber(style: CSSStyleDeclaration, name: string): number {
  return half(radiusOf(style.getPropertyValue(name)))
}

interface PanelParams {
  panelBox: DOMRect
  buttonBox: DOMRect
  panelRadius: number
  buttonRadius: number
  gap: number
}

function panelGeometry(params: PanelParams): PanelGeometry {
  const { panelBox, buttonBox, panelRadius, buttonRadius, gap } = params
  const rightGap = panelBox.right - buttonBox.right
  const bottomGap = panelBox.bottom - buttonBox.bottom

  return {
    panelWidth: half(panelBox.width),
    panelHeight: half(panelBox.height),
    buttonLeft: half(buttonBox.left - panelBox.left),
    buttonRight: half(buttonBox.right - panelBox.left),
    buttonTop: half(buttonBox.top - panelBox.top),
    buttonBottom: half(buttonBox.bottom - panelBox.top),
    panelRadius: half(panelRadius),
    buttonRadius: half(buttonRadius),
    gap,
    inset: half(Math.max(0, Math.min(rightGap, bottomGap))),
  }
}

interface MeasureLiquidParams {
  frame: HTMLElement
  panel: HTMLElement
  field: HTMLElement | null
  button: Element
}

function measureLiquid(params: MeasureLiquidParams): LiquidGeometry | null {
  const { frame, panel, field, button } = params
  const frameBox = frame.getBoundingClientRect()
  const panelBox = panel.getBoundingClientRect()
  const buttonBox = button.getBoundingClientRect()

  if (panelBox.width <= 0 || panelBox.height <= 0) {
    return null
  }

  const bodyStyle = getComputedStyle(panel)
  const buttonRadius = half(radiusOf(getComputedStyle(button).borderTopLeftRadius))
  const gap = tokenNumber(bodyStyle, '--liquid-cutout-gap')

  const body = panelGeometry({
    panelBox,
    buttonBox,
    panelRadius: half(radiusOf(bodyStyle.borderTopLeftRadius)),
    buttonRadius,
    gap,
  })

  let fieldGeometry: PanelGeometry | null = null

  if (!isNil(field)) {
    const fieldBox = field.getBoundingClientRect()

    fieldGeometry = panelGeometry({
      panelBox: fieldBox,
      buttonBox,
      panelRadius: half(radiusOf(getComputedStyle(field).borderTopLeftRadius)),
      buttonRadius,
      gap,
    })
  }

  return {
    panelLeft: half(panelBox.left - frameBox.left),
    panelTop: half(panelBox.top - frameBox.top),
    body,
    field: fieldGeometry,
  }
}

function paintLiquid(paint: LiquidPaint, geometry: LiquidGeometry): void {
  const paths = shapePaths(geometry.body)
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
  shape.dataset.liquidButtonRadius = String(geometry.body.buttonRadius)
  shape.dataset.liquidInset = String(geometry.body.inset)
  shape.dataset.liquidGap = String(geometry.body.gap)
  shape.dataset.liquidCutoutRadius = String(paths.cutout.radius)
  shape.dataset.liquidOuterRadius = String(paths.radii.buttonBottomRight)

  paint.fill.setAttribute('d', paths.fill)
  paint.rim.setAttribute('d', paths.fill)
  paint.surfaceEnd.setAttribute('offset', `${String(paths.surfaceEnd * 100)}%`)
  paint.backdrop.style.clipPath = `path("${paths.panelClip}")`

  if (!isNil(paint.field)) {
    if (isNil(geometry.field)) {
      paint.field.style.clipPath = ''
    } else {
      const fieldPaths = shapePaths(geometry.field)
      const clip = fieldPaths.hasCutout ? `path("${fieldPaths.panelClip}")` : ''

      paint.field.style.clipPath = clip
    }
  }
}

/**
 * Draws one fill and one rim behind the prompt field and the generate button.
 */
function useLiquidDraw() {
  const frameRef = useRef<HTMLDivElement>(null)
  const shapeRef = useRef<SVGSVGElement>(null)
  const fillRef = useRef<SVGPathElement>(null)
  const rimRef = useRef<SVGPathElement>(null)
  const surfaceEndRef = useRef<SVGStopElement>(null)

  useEffect(() => {
    const container = frameRef.current?.parentElement

    const refs: LiquidRefs = {
      frame: frameRef.current,
      shape: shapeRef.current,
      fill: fillRef.current,
      rim: rimRef.current,
      surfaceEnd: surfaceEndRef.current,
      panel: container?.closest<HTMLElement>(PANEL_SELECTOR),
      backdrop: container?.querySelector<HTMLElement>(BACKDROP_SELECTOR),
      field: container?.querySelector<HTMLElement>(FIELD_SELECTOR),
      button: container?.querySelector(BUTTON_SELECTOR),
    }

    if (!hasLiquidRefs(refs)) {
      return
    }

    const { frame, shape, fill, rim, surfaceEnd, panel, backdrop, field, button } = refs

    frame.style.setProperty('--liquid-rim', 'var(--color-line-strong)')

    const paint: LiquidPaint = { shape, fill, rim, surfaceEnd, backdrop, field }
    let lastKey = ''

    // Draw in the resize callback, not a rAF, so a throttled frame does not leave the rim stale.
    const draw = (): void => {
      const geometry = measureLiquid({ frame, panel, field, button })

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

    draw()

    const observer = new ResizeObserver(draw)

    observer.observe(panel)
    observer.observe(button)

    if (!isNil(field)) {
      observer.observe(field)
    }

    return () => {
      observer.disconnect()
    }
  }, [])

  return {
    frameRef,
    shapeRef,
    fillRef,
    rimRef,
    surfaceEndRef,
  }
}

export function LiquidGenerate() {
  const { frameRef, shapeRef, fillRef, rimRef, surfaceEndRef } = useLiquidDraw()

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
    </div>
  )
}
