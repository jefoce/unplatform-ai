import { describe, expect, it } from 'vitest'

import { UPSCALE_SCALES, upscaleTargetsFor } from '@/core/edits/tool-availability'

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
