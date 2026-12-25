// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useGlassStore } from '@/lib/glass-store'
import { useGlassProbe } from '@/lib/use-glass-probe'

/** Frame lengths of the page over time, in milliseconds. */
let frameMs: (nowMs: number) => number = () => {
  return 16
}

const idle = () => {
  return false
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] })

  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    return setTimeout(() => {
      run(performance.now())
    }, frameMs(performance.now()))
  })

  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    clearTimeout(id)
  })

  useGlassStore.setState({ level: 'full', isFallback: false })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the glass probe', () => {
  it('keeps Full when only the opening of the page is slow', () => {
    frameMs = (nowMs) => {
      const isOpening = nowMs < 2500

      return isOpening ? 50 : 16
    }

    renderHook(() => {
      useGlassProbe({ hasActiveToolRun: idle })
    })

    vi.advanceTimersByTime(20_000)
    expect(useGlassStore.getState().isFallback).toBe(false)
  })

  it('drops Full on a computer that stays slow', () => {
    frameMs = () => {
      return 50
    }

    renderHook(() => {
      useGlassProbe({ hasActiveToolRun: idle })
    })

    vi.advanceTimersByTime(20_000)
    expect(useGlassStore.getState().isFallback).toBe(true)
  })
})
