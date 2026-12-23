import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import {
  bandWidthAt,
  type BandWidthField,
  buildBandWidthField,
} from '@/server/tools/mask/band-width'
import { alphaSupportBox } from '@/server/tools/mask/border-distance'
import { buildDepthGuard } from '@/server/tools/mask/depth-guard'
import { measureSharpness } from '@/server/tools/mask/sharpness'

import {
  buildDofPixels,
  DOF_CROSS_POINT,
  DOF_HEIGHT,
  DOF_SHARP_POINT,
  DOF_SOFT_POINT,
  DOF_WIDTH,
  uniformDepth,
} from './helpers/mask-dof-fixture'

function fixtureField() {
  const pixels = buildDofPixels()

  const box = alphaSupportBox({
    alpha: pixels.alpha,
    width: DOF_WIDTH,
    height: DOF_HEIGHT,
  })

  if (isNil(box)) {
    throw new Error('missing synthetic mask box')
  }

  const sharpness = measureSharpness({ source: pixels.source, model: pixels.model, box })

  return { pixels, box, sharpness }
}

function bandAt(params: { field: BandWidthField; x: number; y: number }): number {
  return bandWidthAt({
    field: params.field,
    x: params.x,
    y: params.y,
    fallbackPx: 16,
  })
}

describe('mask adaptive band width', () => {
  it('widens the soft band above the sharp band and caps it at three times', () => {
    const { sharpness } = fixtureField()
    const field = buildBandWidthField({ sharpness, basePx: 16, marginPx: 100 })
    const softBand = bandAt({ field, ...DOF_SOFT_POINT })
    const sharpBand = bandAt({ field, ...DOF_SHARP_POINT })

    expect(sharpBand).toBe(16)
    expect(softBand).toBeGreaterThan(sharpBand)
    expect(softBand).toBeLessThanOrEqual(16 * 3)
    expect(field.maxPx).toBe(softBand)
  })

  it('clamps the adaptive width to the safe margin', () => {
    const { sharpness } = fixtureField()
    const field = buildBandWidthField({ sharpness, basePx: 16, marginPx: 20 })
    const softBand = bandAt({ field, ...DOF_SOFT_POINT })

    expect(softBand).toBeGreaterThan(16)
    expect(softBand).toBeLessThanOrEqual(20)
  })

  it('keeps the base band for a sharp source', () => {
    const { pixels } = fixtureField()
    const model = pixels.model
    const source = { data: Buffer.from(model.data), width: DOF_WIDTH, height: DOF_HEIGHT }
    const box = alphaSupportBox({ alpha: pixels.alpha, width: DOF_WIDTH, height: DOF_HEIGHT })

    if (isNil(box)) {
      throw new Error('missing synthetic mask box')
    }

    const sharpness = measureSharpness({ source, model, box })
    const field = buildBandWidthField({ sharpness, basePx: 16, marginPx: 100 })

    expect(bandAt({ field, ...DOF_SOFT_POINT })).toBe(16)
    expect(field.maxPx).toBe(16)
  })
})

describe('mask depth guarded band width', () => {
  it('stops the widened band at a depth boundary and keeps the same-layer band', () => {
    const { pixels, box, sharpness } = fixtureField()
    const unguarded = buildBandWidthField({ sharpness, basePx: 16, marginPx: 100 })

    const guard = buildDepthGuard({
      alpha: pixels.alpha,
      width: DOF_WIDTH,
      height: DOF_HEIGHT,
      box,
      depth: pixels.depth,
    })

    expect(guard).not.toBeNull()

    const guarded = buildBandWidthField({
      sharpness,
      basePx: 16,
      marginPx: 100,
      depthGuard: guard,
    })

    expect(bandAt({ field: unguarded, ...DOF_CROSS_POINT })).toBeGreaterThan(16)
    expect(bandAt({ field: guarded, ...DOF_CROSS_POINT })).toBe(0)
    expect(bandAt({ field: guarded, ...DOF_SOFT_POINT })).toBeGreaterThan(16)
  })

  it('falls back to the sharpness band when depth is absent or flat', () => {
    const { pixels, box, sharpness } = fixtureField()
    const reference = buildBandWidthField({ sharpness, basePx: 16, marginPx: 100 })

    const fallback = buildBandWidthField({
      sharpness,
      basePx: 16,
      marginPx: 100,
      depthGuard: null,
    })

    const flat = buildDepthGuard({
      alpha: pixels.alpha,
      width: DOF_WIDTH,
      height: DOF_HEIGHT,
      box,
      depth: uniformDepth(),
    })

    expect(flat).toBeNull()

    expect(bandAt({ field: fallback, ...DOF_SOFT_POINT })).toBe(
      bandAt({ field: reference, ...DOF_SOFT_POINT }),
    )
  })
})
