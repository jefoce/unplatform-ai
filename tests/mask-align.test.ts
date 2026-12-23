import { describe, expect, it } from 'vitest'

import { alignModelToSource } from '@/server/tools/mask/align'
import { isNearIdentityAlignment } from '@/server/tools/mask/align-config'
import { estimateModelAlignment } from '@/server/tools/mask/align-estimate'
import { warpModelAlignment } from '@/server/tools/mask/align-warp'

import {
  ALIGN_FIXTURE_HEIGHT,
  ALIGN_FIXTURE_WIDTH,
  maskArea,
  ringMismatch,
  shiftedModel,
  sourceTexture,
} from './helpers/mask-align-fixture'

describe('model alignment before natural compositing', () => {
  it('recovers a small translation and scale from pixels outside the mask', () => {
    const source = sourceTexture()
    const expected = { shiftX: 2.5, shiftY: -1.5, scale: 1.012 }
    const model = shiftedModel({ source, alignment: expected })

    const estimated = estimateModelAlignment({
      source,
      model,
      area: maskArea(),
      width: ALIGN_FIXTURE_WIDTH,
      height: ALIGN_FIXTURE_HEIGHT,
    })

    expect(Math.abs(estimated.shiftX - expected.shiftX)).toBeLessThanOrEqual(0.4)
    expect(Math.abs(estimated.shiftY - expected.shiftY)).toBeLessThanOrEqual(0.4)
    expect(Math.abs(estimated.scale - expected.scale)).toBeLessThanOrEqual(0.006)
  })

  it('leaves an identity raw output byte-identical and skips the warp', () => {
    const source = sourceTexture()

    const aligned = alignModelToSource({
      source,
      model: source,
      area: maskArea(),
      width: ALIGN_FIXTURE_WIDTH,
      height: ALIGN_FIXTURE_HEIGHT,
    })

    const nearIdentity = { shiftX: 0.1, shiftY: -0.1, scale: 1.0005 }

    expect(aligned.isWarped).toBe(false)
    expect(aligned.pixels).toBe(source)
    expect(aligned.alignment).toEqual({ shiftX: 0, shiftY: 0, scale: 1 })
    expect(isNearIdentityAlignment(nearIdentity)).toBe(true)
    expect(warpModelAlignment({ model: source, alignment: nearIdentity })).toBe(source)
  })

  it('warps the displaced model back and reduces mismatch around the mask border', () => {
    const source = sourceTexture()
    const alignment = { shiftX: 2.5, shiftY: -1.5, scale: 1.012 }
    const raw = shiftedModel({ source, alignment })

    const aligned = alignModelToSource({
      source,
      model: raw,
      area: maskArea(),
      width: ALIGN_FIXTURE_WIDTH,
      height: ALIGN_FIXTURE_HEIGHT,
    })

    const before = ringMismatch({ source, model: raw, radius: 4 })
    const after = ringMismatch({ source, model: aligned.pixels, radius: 4 })

    expect(aligned.isWarped).toBe(true)
    expect(aligned.alignment.shiftX).toBeGreaterThan(0)
    expect(aligned.alignment.shiftY).toBeLessThan(0)
    expect(after).toBeLessThan(before * 0.5)
  })
})
