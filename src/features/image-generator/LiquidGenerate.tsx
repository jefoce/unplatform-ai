'use client'

import { type ReactNode, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

interface LiquidGenerateProps {
  isEnabled: boolean
  children: ReactNode
}

const PANEL_SELECTOR = '[data-image-prompt-input], [data-tool-bar-input]'
const LIQUID_GRADIENT_ID = 'liquid-fill-gradient'
const FILLET_MIN = 16
const FILLET_MAX = 26
const FILLET_OFFSET = 12
const BOTTOM_RADIUS = 12
const HALF = 2

function half(value: number): number {
  return Math.round(value * HALF) / HALF
}

interface ShapeParams {
  gap: number
  width: number
  height: number
}

interface ShapePaths {
  fill: string
  rim: string
  filletFraction: number
}

function filletRadius(params: ShapeParams): number {
  const { gap, width, height } = params
  const room = height + gap - BOTTOM_RADIUS
  const limit = Math.min(width * 0.4, room)

  return half(Math.max(FILLET_MIN, Math.min(FILLET_MAX, gap + FILLET_OFFSET, limit)))
}

/**
 * One droplet outline: the panel bottom runs into a concave fillet, then the
 * button body with rounded bottom corners. Fill and rim share the same shape.
 */
function shapePaths(params: ShapeParams): ShapePaths {
  const { gap, width, height } = params
  const bottom = half(gap + height)
  const radius = half(Math.min(BOTTOM_RADIUS, height / 2, width / 2))
  const fillet = filletRadius(params)
  const filletEnd = half(Math.max(fillet, bottom - radius))

  const fill = [
    `M ${String(width)} 0`,
    `L ${String(fillet)} 0`,
    `Q ${String(fillet)} ${String(fillet)} 0 ${String(fillet)}`,
    `L 0 ${String(filletEnd)}`,
    `Q 0 ${String(bottom)} ${String(radius)} ${String(bottom)}`,
    `L ${String(width - radius)} ${String(bottom)}`,
    `Q ${String(width)} ${String(bottom)} ${String(width)} ${String(bottom - radius)}`,
    'Z',
  ].join(' ')

  const rim = [
    `M ${String(width)} 0`,
    `L ${String(width)} ${String(bottom - radius)}`,
    `Q ${String(width)} ${String(bottom)} ${String(width - radius)} ${String(bottom)}`,
    `L ${String(radius)} ${String(bottom)}`,
    `Q 0 ${String(bottom)} 0 ${String(bottom - radius)}`,
    `L 0 ${String(fillet)}`,
    `Q ${String(fillet)} ${String(fillet)} ${String(fillet)} 0`,
    `L ${String(width)} 0`,
    'Z',
  ].join(' ')

  const filletFraction = bottom > 0 ? fillet / bottom : 0

  return { fill, rim, filletFraction }
}

/**
 * Joins the generate button to the panel above as one liquid droplet, with a
 * measured concave fillet redrawn on resize and a subtle accent glow.
 */
export function LiquidGenerate(props: LiquidGenerateProps) {
  const { isEnabled } = props
  const frameRef = useRef<HTMLDivElement>(null)
  const shapeRef = useRef<SVGSVGElement>(null)
  const fillRef = useRef<SVGPathElement>(null)
  const rimRef = useRef<SVGPathElement>(null)
  const gradientStopRef = useRef<SVGStopElement>(null)

  useEffect(() => {
    const frame = frameRef.current

    if (isNil(frame)) {
      return
    }

    const draw = (): void => {
      const button = frame.querySelector('button')
      const panel = frame.closest('[data-image-prompt-bar]')?.querySelector(PANEL_SELECTOR)
      const shape = shapeRef.current
      const fill = fillRef.current
      const rim = rimRef.current
      const gradientStop = gradientStopRef.current

      if (isNil(button) || isNil(panel) || isNil(shape) || isNil(fill) || isNil(rim)) {
        return
      }

      const frameBox = frame.getBoundingClientRect()
      const buttonBox = button.getBoundingClientRect()
      const panelBox = panel.getBoundingClientRect()

      const width = half(buttonBox.width)
      const height = half(buttonBox.height)
      const gap = half(Math.max(0, buttonBox.top - panelBox.bottom))
      const left = half(buttonBox.left - frameBox.left)
      const bottom = half(gap + height)

      shape.style.left = `${String(left)}px`
      shape.style.top = `${String(-gap)}px`
      shape.style.width = `${String(width)}px`
      shape.style.height = `${String(bottom)}px`
      shape.setAttribute('viewBox', `0 0 ${String(width)} ${String(bottom)}`)

      const paths = shapePaths({ gap, width, height })

      fill.setAttribute('d', paths.fill)
      rim.setAttribute('d', paths.rim)
      gradientStop?.setAttribute('offset', `${String(paths.filletFraction * 100)}%`)
    }

    draw()

    const observer = new ResizeObserver(draw)

    observer.observe(frame)

    return () => {
      observer.disconnect()
    }
  }, [])

  return (
    <div ref={frameRef} className="relative isolate ml-auto shrink-0" data-liquid-generate>
      {isEnabled && (
        <span
          aria-hidden
          className="pointer-events-none absolute -top-16 -left-16 -z-10 size-32 rounded-full liquid-glow"
        />
      )}
      <svg
        ref={shapeRef}
        aria-hidden
        className="pointer-events-none absolute -z-10"
        data-liquid-shape
      >
        <defs>
          <linearGradient id={LIQUID_GRADIENT_ID} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-surface)" />
            <stop ref={gradientStopRef} offset="0%" stopColor="var(--color-accent)" />
          </linearGradient>
        </defs>
        <path ref={fillRef} className="liquid-fill" />
        <path ref={rimRef} className="liquid-rim" fill="none" strokeWidth={1} />
      </svg>
      {props.children}
    </div>
  )
}
