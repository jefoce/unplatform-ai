'use client'

import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import { BLUR_DOTS_FADE_MS } from '@/features/tools/blur-preview-store'

import {
  accentOf,
  drawSweepFrame,
  paintFrame,
  planeOf,
  prefersReducedMotion,
} from './blur-depth-field'

const SWEEP_MS = 300

interface BlurDepthScanProps {
  depthUrl: string | null
  focus: number | null
  focusDepth: number | null
  isVisible: boolean
}

/**
 * Keeps the dot canvas mounted through the fade and reports whether it fades.
 * Reduced motion drops it on the next commit, without a transition.
 */
function useDotsFade(isVisible: boolean): boolean {
  const [isFading, setIsFading] = useState(false)
  const [isPrevVisible, setIsPrevVisible] = useState(isVisible)

  if (isPrevVisible !== isVisible) {
    setIsPrevVisible(isVisible)
    setIsFading(!isVisible && !prefersReducedMotion())
  }

  useEffect(() => {
    if (!isFading) {
      return
    }

    const timer = setTimeout(() => {
      setIsFading(false)
    }, BLUR_DOTS_FADE_MS)

    return () => {
      clearTimeout(timer)
    }
  }, [isFading])

  return isFading
}

/**
 * Depth dot field over the Blur preview, plus one sweep when the focus moves.
 */
export function BlurDepthScan(props: BlurDepthScanProps) {
  const { depthUrl, focus, focusDepth, isVisible } = props
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const previousPlaneRef = useRef<number | null>(null)
  const frameRef = useRef<number | null>(null)
  const plane = planeOf(focus, focusDepth)
  const isFading = useDotsFade(isVisible)
  const isMounted = isVisible || isFading

  useEffect(() => {
    const canvas = canvasRef.current

    if (!isVisible || isNil(canvas) || isNil(depthUrl) || isNil(plane)) {
      return
    }

    let isCancelled = false

    const draw = (image: HTMLImageElement): void => {
      const shouldSweep =
        !prefersReducedMotion() &&
        !isNil(previousPlaneRef.current) &&
        previousPlaneRef.current !== plane

      const state = paintFrame({ canvas, image, plane, accent: accentOf(canvas), shouldSweep })

      previousPlaneRef.current = plane

      if (isNil(state)) {
        return
      }

      const start = performance.now()

      const step = (now: number): void => {
        if (isCancelled) {
          return
        }

        drawSweepFrame({ ...state, progress: Math.min(1, (now - start) / SWEEP_MS) })

        if (now - start < SWEEP_MS) {
          frameRef.current = requestAnimationFrame(step)
        }
      }

      frameRef.current = requestAnimationFrame(step)
    }

    const loaded = imageRef.current
    let pending: HTMLImageElement | null = null

    if (!isNil(loaded) && loaded.src === depthUrl && loaded.complete) {
      draw(loaded)
    } else {
      const image = new Image()

      pending = image

      image.onload = () => {
        imageRef.current = image
        draw(image)
      }

      image.src = depthUrl
    }

    return () => {
      isCancelled = true

      if (!isNil(pending)) {
        pending.onload = null
      }

      if (!isNil(frameRef.current)) {
        cancelAnimationFrame(frameRef.current)
      }
    }
  }, [depthUrl, isVisible, plane])

  if (!isMounted || isNil(plane)) {
    return null
  }

  const opacity = isFading ? 0 : 1

  const style: CSSProperties = {
    opacity,
    transition: `opacity ${String(BLUR_DOTS_FADE_MS)}ms`,
  }

  return (
    <canvas
      ref={canvasRef}
      data-blur-depth-scan
      data-blur-dots
      aria-hidden
      className="pointer-events-none absolute inset-0 size-full"
      style={style}
    />
  )
}
