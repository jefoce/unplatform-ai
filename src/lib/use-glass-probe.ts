'use client'

import { useEffect } from 'react'

import { FALLBACK_PROBE_MS } from '@/core/constants'
import { IS_INLINED_E2E } from '@/core/fast-timing-gate'

import { p95, shouldFallback, shouldProbeGlass } from './glass-fallback'
import { useGlassStore } from './glass-store'

const SETTLE_FRAMES = 2

/** Slow windows in a row before Full is dropped. Opening a page is slow once, slow glass always is. */
const SLOW_WINDOWS = 3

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

export interface UseGlassProbeParams {
  hasActiveToolRun: () => boolean
}

/**
 * Probes frame time at startup and stops at the first smooth window.
 * A running tool or an applied fallback never changes the glass level.
 */
export function useGlassProbe(params: UseGlassProbeParams): void {
  const { hasActiveToolRun } = params

  const level = useGlassStore((state) => {
    return state.level
  })

  const isFallback = useGlassStore((state) => {
    return state.isFallback
  })

  const applyFallback = useGlassStore((state) => {
    return state.applyFallback
  })

  useEffect(() => {
    // The e2e CPU throttle reads as slow frames, so the probe would drop Full
    // before the glass cases can check the requested level.
    if (IS_INLINED_E2E) {
      return
    }

    const gate = {
      isFull: level === 'full',
      isFallback,
      hasActiveToolRun: hasActiveToolRun(),
    }

    if (!shouldProbeGlass(gate)) {
      return
    }

    let isCancelled = false
    let cancelProbe: (() => void) | null = null
    let settleId = 0
    let settled = 0
    let slowWindows = 0

    const probe = () => {
      if (isCancelled || hasActiveToolRun()) {
        return
      }

      cancelProbe = startProbe((p95Ms) => {
        if (isCancelled || hasActiveToolRun() || !shouldFallback(p95Ms)) {
          return
        }

        slowWindows += 1

        if (slowWindows >= SLOW_WINDOWS) {
          applyFallback()

          return
        }

        probe()
      })
    }

    // Skip the first frames, so a startup paint is not read as slow glass.
    const settle = () => {
      if (isCancelled) {
        return
      }

      settled += 1

      if (settled >= SETTLE_FRAMES) {
        probe()

        return
      }

      settleId = requestAnimationFrame(settle)
    }

    settleId = requestAnimationFrame(settle)

    return () => {
      isCancelled = true
      cancelAnimationFrame(settleId)
      cancelProbe?.()
    }
  }, [level, isFallback, applyFallback, hasActiveToolRun])
}
