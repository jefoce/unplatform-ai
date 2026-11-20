'use client'

import { useEffect } from 'react'

import { FALLBACK_PROBE_MS } from '@/core/constants'

import { p95, shouldFallback } from './glass-fallback'
import { useGlassStore } from './glass-store'

/**
 * Collects a probe window of frame times and reports their p95 once.
 */
function startProbe(onFinish: (p95Ms: number) => void): () => void {
  const samples: number[] = []
  let last = performance.now()
  let frameId = 0
  let isActive = true

  const tick = (now: number) => {
    if (!isActive) {
      return
    }

    samples.push(now - last)
    last = now
    frameId = requestAnimationFrame(tick)
  }

  frameId = requestAnimationFrame(tick)

  const timer = setTimeout(() => {
    isActive = false
    cancelAnimationFrame(frameId)
    onFinish(p95(samples))
  }, FALLBACK_PROBE_MS)

  return () => {
    isActive = false
    cancelAnimationFrame(frameId)
    clearTimeout(timer)
  }
}

/**
 * Probes frame time at startup and on focus.
 * Keeps Full only when the p95 stays under the bound for the session.
 */
export function useGlassProbe(): void {
  const shouldProbe = useGlassStore((state) => {
    return state.level === 'full' && !state.isFallback
  })

  const applyFallback = useGlassStore((state) => {
    return state.applyFallback
  })

  useEffect(() => {
    if (!shouldProbe) {
      return
    }

    const handleResult = (p95Ms: number) => {
      if (shouldFallback(p95Ms)) {
        applyFallback()
      }
    }

    let cancel = startProbe(handleResult)

    const handleFocus = () => {
      cancel()
      cancel = startProbe(handleResult)
    }

    window.addEventListener('focus', handleFocus)

    return () => {
      cancel()
      window.removeEventListener('focus', handleFocus)
    }
  }, [shouldProbe, applyFallback])
}
