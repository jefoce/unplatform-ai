'use client'

import { useEffect, useMemo, useState } from 'react'
import { isEmpty } from 'lodash-es'

import { cn } from '@/lib/cn'

import { contourPath, maskContours } from './mask-contour'
import { MaskMagicDefs } from './mask-magic-defs'

const DRAW_MS = 700
const HOLD_MS = 150
const FADE_MS = 450
const STATIC_MS = 600
const STROKE_PX = 3
const GRADIENT_ID = 'mask-magic-gradient'
const BLUR_ID = 'mask-magic-blur'

interface MaskMagicOutlineProps {
  mask: Uint8Array
  width: number
  height: number
  onDone: () => void
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') {
    return false
  }

  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Marching-squares outline that draws once over a segment result, then leaves.
 */
export function MaskMagicOutline(props: MaskMagicOutlineProps) {
  const { mask, width, height, onDone } = props

  const paths = useMemo(() => {
    const contours = maskContours({ mask, width, height, epsilon: 1.5 })

    return contours.map((contour) => {
      return contourPath(contour)
    })
  }, [mask, width, height])

  const isStatic = useMemo(() => {
    return prefersReducedMotion()
  }, [])

  const [isDrawn, setIsDrawn] = useState(isStatic)
  const [isFading, setIsFading] = useState(false)

  useEffect(() => {
    if (isStatic) {
      const exit = setTimeout(onDone, STATIC_MS)

      return () => {
        clearTimeout(exit)
      }
    }

    const frame = requestAnimationFrame(() => {
      setIsDrawn(true)
    })

    const fade = setTimeout(() => {
      setIsFading(true)
    }, DRAW_MS + HOLD_MS)

    const exit = setTimeout(onDone, DRAW_MS + HOLD_MS + FADE_MS)

    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(fade)
      clearTimeout(exit)
    }
  }, [isStatic, onDone])

  if (isEmpty(paths)) {
    return null
  }

  const dashOffset = isDrawn ? 0 : '100%'

  const dashTransition = isStatic
    ? undefined
    : `stroke-dashoffset ${DRAW_MS}ms cubic-bezier(0.22, 0.61, 0.36, 1)`

  const fadeTransition = isStatic ? undefined : `opacity ${FADE_MS}ms linear`
  const opacity = isStatic ? 0.6 : undefined

  return (
    <svg
      data-mask-magic
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 size-full', isFading && 'opacity-0')}
      viewBox={`0 0 ${width} ${height}`}
      style={{ transition: fadeTransition, opacity }}
    >
      <MaskMagicDefs gradientId={GRADIENT_ID} blurId={BLUR_ID} />
      {paths.map((path) => {
        return (
          <g key={path}>
            <path
              d={path}
              fill="none"
              stroke={`url(#${GRADIENT_ID})`}
              strokeWidth={STROKE_PX}
              strokeLinecap="round"
              filter={`url(#${BLUR_ID})`}
              opacity={0.7}
            />
            <path
              data-mask-magic-path
              d={path}
              fill="none"
              stroke={`url(#${GRADIENT_ID})`}
              strokeWidth={STROKE_PX}
              strokeLinecap="round"
              strokeDasharray="100%"
              strokeDashoffset={dashOffset}
              style={{ transition: dashTransition }}
            />
          </g>
        )
      })}
    </svg>
  )
}
