import { afterEach, describe, expect, it, vi } from 'vitest'

import { clipMaskRect } from '@/core/tools/mask/mask-region'
import { createMaskStrokeSession } from '@/core/tools/mask/mask-stroke'
import { createLiveStroke } from '@/features/tools/mask/mask-display-stroke'
import { buildTintPixels } from '@/features/tools/mask/mask-raster'

const IMAGE = 4096
const FULL_RADIUS = 400
const ZOOM = 0.25
const SAMPLES = 400
const BASELINE_SAMPLES = 120

interface FakeMetrics {
  drawImage: number
  putImageData: number
  bytes: number
}

function fakeContext(metrics: FakeMetrics): CanvasRenderingContext2D {
  const context = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    clearRect: () => {},
    drawImage: () => {
      metrics.drawImage += 1
    },
    createImageData: (width: number, height: number) => {
      return { data: new Uint8ClampedArray(width * height * 4) }
    },
    getImageData: (x: number, y: number, width: number, height: number) => {
      return { data: new Uint8ClampedArray(width * height * 4) }
    },
    putImageData: () => {
      metrics.putImageData += 1
    },
  }

  return context as unknown as CanvasRenderingContext2D
}

function fakeCanvas(width: number, height: number, metrics: FakeMetrics): HTMLCanvasElement {
  const canvas = {
    width,
    height,
    getContext: () => {
      return fakeContext(metrics)
    },
  }

  return canvas as unknown as HTMLCanvasElement
}

function nowMs(): number {
  return Number(process.hrtime.bigint()) / 1_000_000
}

function percentile(values: number[], ratio: number): number {
  const sorted = [...values].sort((left, right) => {
    return left - right
  })

  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)

  return sorted[index] ?? 0
}

function nextPoint(index: number): { x: number; y: number } {
  const middle = IMAGE / 2

  return {
    x: middle + Math.sin(index * 0.15) * (middle - 400),
    y: middle + Math.cos(index * 0.09) * (middle - 400),
  }
}

function liveDurations(): number[] {
  const metrics: FakeMetrics = { drawImage: 0, putImageData: 0, bytes: 0 }
  const canvas = fakeCanvas(Math.round(IMAGE * ZOOM), Math.round(IMAGE * ZOOM), metrics)

  vi.stubGlobal('document', {
    createElement: () => {
      return fakeCanvas(1, 1, metrics)
    },
  })

  const session = createLiveStroke({
    canvas,
    width: IMAGE,
    height: IMAGE,
    radius: FULL_RADIUS,
    hardness: 0,
    isErase: false,
    zoomScale: ZOOM,
  })

  if (session === null) {
    throw new Error('Live stroke needs a 2D context')
  }

  session.dab(nextPoint(0))

  const durations: number[] = []

  for (let index = 1; index < SAMPLES; index += 1) {
    const point = nextPoint(index)
    const started = nowMs()

    session.extend(point)
    durations.push(nowMs() - started)
  }

  expect(metrics.drawImage).toBeGreaterThan(0)

  return durations
}

function baselineDurations(): number[] {
  const mask = new Uint8Array(IMAGE * IMAGE)

  const session = createMaskStrokeSession({
    mask,
    width: IMAGE,
    height: IMAGE,
    radius: FULL_RADIUS,
    hardness: 0,
    isErase: false,
  })

  session.dab(nextPoint(0))

  const durations: number[] = []
  let bytes = 0

  for (let index = 1; index < BASELINE_SAMPLES; index += 1) {
    const point = nextPoint(index)
    const started = nowMs()
    const rect = session.extend(point)

    if (rect !== null) {
      const clipped = clipMaskRect(rect, { width: IMAGE, height: IMAGE })

      if (clipped !== null) {
        bytes += buildTintPixels({ mask, maskWidth: IMAGE, rect: clipped }).length
      }
    }

    durations.push(nowMs() - started)
  }

  expect(bytes).toBeGreaterThan(0)

  return durations
}

describe('mask brush frame time', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('keeps the display stroke under one frame at a 400 px brush', () => {
    const live = liveDurations()
    const baseline = baselineDurations()
    const liveP95 = percentile(live, 0.95)
    const baselineP95 = percentile(baseline, 0.95)

    console.log(
      `mask brush p95: display ${liveP95.toFixed(3)} ms (n=${String(live.length)}), ` +
        `full raster ${baselineP95.toFixed(3)} ms (n=${String(baseline.length)})`,
    )

    expect(liveP95).toBeLessThan(16.7)
  })
})
