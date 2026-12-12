import { describe, expect, it } from 'vitest'

import { clipMaskRect, type MaskRect } from '@/core/tools/mask/mask-region'
import { createMaskStrokeSession } from '@/core/tools/mask/mask-stroke'
import { createLiveStroke } from '@/features/tools/mask/mask-display-stroke'
import { buildTintPixels } from '@/features/tools/mask/mask-raster'
import type { Renderer } from '@/features/tools/mask/mask-renderer'

const IMAGE = 4096
const FULL_RADIUS = 400
const ZOOM = 0.25
const SAMPLES = 400
const BASELINE_SAMPLES = 120

interface FakeMetrics {
  paints: number
  bytes: number
}

function fakeRenderer(metrics: FakeMetrics): Renderer {
  const renderer = {
    paintMaskRegion: ({ mask, rect }: { mask: Uint8Array; rect: MaskRect }) => {
      metrics.paints += 1
      metrics.bytes += buildTintPixels({ mask, maskWidth: IMAGE, rect }).length
    },
    paintRegion: () => {},
  }

  return renderer as unknown as Renderer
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
  const metrics: FakeMetrics = { paints: 0, bytes: 0 }
  const mask = new Uint8Array(IMAGE * IMAGE)

  const session = createLiveStroke({
    renderer: fakeRenderer(metrics),
    mask,
    width: IMAGE,
    height: IMAGE,
    radius: FULL_RADIUS,
    hardness: 0,
    isErase: false,
    zoomScale: ZOOM,
  })

  if (session === null) {
    throw new Error('Live stroke needs a renderer')
  }

  session.dab(nextPoint(0))

  const durations: number[] = []

  for (let index = 1; index < SAMPLES; index += 1) {
    const point = nextPoint(index)
    const started = nowMs()

    session.extend(point)
    durations.push(nowMs() - started)
  }

  expect(metrics.paints).toBeGreaterThan(0)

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
