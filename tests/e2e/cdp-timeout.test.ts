import { describe, expect, it } from 'vitest'

import {
  BASE_CDP_TIMEOUT_MS,
  captureScreenshotParams,
  cdpTimeoutMs,
  clipRect,
  cpuThrottleRate,
  scaledDuration,
} from './lib/cdp-limits.mjs'

describe('cpuThrottleRate', () => {
  it('reads a 4x rate and falls back to 1 on an empty or invalid value', () => {
    expect(cpuThrottleRate('4')).toBe(4)
    expect(cpuThrottleRate('')).toBe(1)
    expect(cpuThrottleRate('nope')).toBe(1)
  })
})

describe('cdpTimeoutMs', () => {
  it('keeps the base timeout when the run is not throttled', () => {
    expect(cdpTimeoutMs({ baseMs: BASE_CDP_TIMEOUT_MS, rate: 1 })).toBe(30_000)
  })

  it('scales the base timeout by the CPU throttle rate', () => {
    expect(cdpTimeoutMs({ baseMs: BASE_CDP_TIMEOUT_MS, rate: 4 })).toBe(120_000)
  })

  it('never shortens the timeout below the base', () => {
    expect(cdpTimeoutMs({ baseMs: BASE_CDP_TIMEOUT_MS, rate: 0.5 })).toBe(30_000)
  })

  it('scales an explicit timeout the same way', () => {
    expect(cdpTimeoutMs({ baseMs: BASE_CDP_TIMEOUT_MS, rate: 4, timeoutMs: 5_000 })).toBe(20_000)
  })
})

describe('scaledDuration', () => {
  it('scales a navigation deadline by the CPU throttle rate', () => {
    expect(scaledDuration(30_000, 4)).toBe(120_000)
    expect(scaledDuration(30_000, 1)).toBe(30_000)
  })
})

describe('captureScreenshotParams', () => {
  it('captures the full viewport when no rect is given', () => {
    expect(captureScreenshotParams()).toEqual({ format: 'png' })
  })

  it('passes a clip rect for the needed rect', () => {
    expect(captureScreenshotParams({ x: 10.4, y: 20.6, width: 100.2, height: 50.8 })).toEqual({
      format: 'png',
      clip: { x: 10, y: 21, width: 100, height: 51, scale: 1 },
    })
  })
})

describe('clipRect', () => {
  it('insets the rect and clamps to at least one pixel', () => {
    expect(clipRect({ x: 0, y: 0, width: 10, height: 10 }, 6)).toEqual({
      x: 6,
      y: 6,
      width: 1,
      height: 1,
      scale: 1,
    })
  })
})
