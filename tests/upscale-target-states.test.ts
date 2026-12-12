import { describe, expect, it } from 'vitest'

import { MAX_IMAGE_PIXELS } from '@/core/constants'
import { UPSCALE_SCALES, upscaleTargetsFor } from '@/core/edits/tool-availability'
import type { PixelSize } from '@/core/media/geometry'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import { upscaleResultSize } from '@/core/tools/upscale/result-size'

describe('upscale targets for', () => {
  it('enables every scale while the source size is unknown', () => {
    const targets = upscaleTargetsFor({ size: null, scales: [2, 4], media: 'image' })

    expect(targets).toEqual([
      { scale: 2, enabled: true, reason: null },
      { scale: 4, enabled: true, reason: null },
    ])
  })

  it('builds only the requested scales', () => {
    const targets = upscaleTargetsFor({
      size: { width: 320, height: 240 },
      scales: [4],
      media: 'video',
    })

    expect(targets).toEqual([{ scale: 4, enabled: true, reason: null }])
  })

  it('keeps the pixel cap reason', () => {
    const targets = upscaleTargetsFor({
      size: { width: 16384, height: 4096 },
      scales: UPSCALE_SCALES,
      media: 'image',
    })

    expect(targets).toEqual([
      { scale: 2, enabled: true, reason: null },
      { scale: 4, enabled: false, reason: 'Result would be too large' },
    ])
  })
})

interface ResultCase {
  source: PixelSize
  scale: UpscaleScale
  maxPixels: number
  width: number
  height: number
  cappedFrom: PixelSize | null
}

const resultCases: ResultCase[] = [
  {
    source: { width: 640, height: 640 },
    scale: 2,
    maxPixels: 4096 * 4096,
    width: 1280,
    height: 1280,
    cappedFrom: null,
  },
  {
    source: { width: 2560, height: 2560 },
    scale: 2,
    maxPixels: 4096 * 4096,
    width: 4096,
    height: 4096,
    cappedFrom: { width: 5120, height: 5120 },
  },
  {
    source: { width: 1280, height: 1280 },
    scale: 2,
    maxPixels: MAX_IMAGE_PIXELS,
    width: 2560,
    height: 2560,
    cappedFrom: null,
  },
  {
    source: { width: 2560, height: 2560 },
    scale: 4,
    maxPixels: MAX_IMAGE_PIXELS,
    width: 10240,
    height: 10240,
    cappedFrom: null,
  },
]

describe('upscale result size', () => {
  it.each(resultCases)('sizes $source.width×$source.height at $scale x', (testCase) => {
    expect(
      upscaleResultSize({
        source: testCase.source,
        scale: testCase.scale,
        maxPixels: testCase.maxPixels,
      }),
    ).toEqual({
      width: testCase.width,
      height: testCase.height,
      cappedFrom: testCase.cappedFrom,
    })
  })
})
