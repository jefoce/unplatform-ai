'use client'

import { type ReactNode, useEffect, useRef } from 'react'
import { isNil } from 'lodash-es'

interface LiquidGenerateProps {
  isEnabled: boolean
  children: ReactNode
}

const FILLET_RATIO = 0.35
const FILLET_HEIGHT_RATIO = 0.22

/**
 * Cuts a smooth fillet into the top-left of the generate button so the
 * prompt field and the button read as one shape, and glows from the joint.
 */
export function LiquidGenerate(props: LiquidGenerateProps) {
  const { isEnabled } = props
  const frameRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const frame = frameRef.current

    if (isNil(frame)) {
      return
    }

    const draw = () => {
      const button = frame.querySelector('button')

      if (isNil(button)) {
        return
      }

      const { width, height } = button.getBoundingClientRect()
      const w = Math.round(width * 2) / 2
      const h = Math.round(height * 2) / 2
      const rx = Math.round(w * FILLET_RATIO * 2) / 2
      const ry = Math.round(Math.min(rx, h * FILLET_HEIGHT_RATIO) * 2) / 2

      button.style.clipPath = `path('M ${String(rx)} 0 L ${String(w)} 0 L ${String(w)} ${String(h)} L 0 ${String(h)} L 0 ${String(ry)} Q ${String(rx)} ${String(ry)} ${String(rx)} 0 Z')`
    }

    draw()

    const observer = new ResizeObserver(draw)

    observer.observe(frame)

    return () => {
      observer.disconnect()

      const button = frame.querySelector('button')

      if (!isNil(button)) {
        button.style.clipPath = ''
      }
    }
  }, [])

  return (
    <div ref={frameRef} className="relative isolate ml-auto shrink-0" data-liquid-generate>
      {isEnabled && (
        <span
          aria-hidden
          className="pointer-events-none absolute -top-24 -left-24 -z-10 size-52 rounded-full liquid-glow"
        />
      )}
      {props.children}
    </div>
  )
}
