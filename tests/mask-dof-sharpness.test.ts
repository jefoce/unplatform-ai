import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { blurModelToMatch } from '@/server/tools/mask/blur-match'
import { alphaSupportBox } from '@/server/tools/mask/border-distance'
import type { RgbaPixels } from '@/server/tools/mask/pixels'
import {
  measureSharpness,
  sharpnessTileIndex,
  softnessAtPoint,
} from '@/server/tools/mask/sharpness'

import {
  buildDofPixels,
  DOF_HEIGHT,
  DOF_SHARP_POINT,
  DOF_SOFT_POINT,
  DOF_SOFT_RECT,
  DOF_WIDTH,
  laplacianEnergy,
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

interface EnergyAtParams {
  pixels: RgbaPixels
}

function energyAt(params: EnergyAtParams): number {
  return laplacianEnergy({
    pixels: params.pixels,
    left: DOF_SOFT_RECT.left,
    top: DOF_SOFT_RECT.top,
    width: DOF_SOFT_RECT.width,
    height: DOF_SOFT_RECT.height,
  })
}

describe('mask defocus sharpness', () => {
  it('finds the soft source tiles and their sharp model tiles', () => {
    const { sharpness } = fixtureField()

    const softTile = sharpnessTileIndex({
      field: sharpness,
      x: DOF_SOFT_POINT.x,
      y: DOF_SOFT_POINT.y,
    })

    const sharpTile = sharpnessTileIndex({
      field: sharpness,
      x: DOF_SHARP_POINT.x,
      y: DOF_SHARP_POINT.y,
    })

    expect(sharpness.source[softTile] ?? 0).toBeLessThan((sharpness.model[softTile] ?? 0) * 0.25)
    expect(sharpness.source[sharpTile] ?? 0).toBeCloseTo(sharpness.model[sharpTile] ?? 0, 2)
    expect(softnessAtPoint({ field: sharpness, ...DOF_SOFT_POINT })).toBeGreaterThan(0.5)
    expect(softnessAtPoint({ field: sharpness, ...DOF_SHARP_POINT })).toBeLessThan(0.02)
  })

  it('keeps the base band and bytes when source and model sharpness match', () => {
    const pixels = buildDofPixels()
    const model = pixels.model
    const source = { data: Buffer.from(model.data), width: DOF_WIDTH, height: DOF_HEIGHT }

    const box = alphaSupportBox({
      alpha: pixels.alpha,
      width: DOF_WIDTH,
      height: DOF_HEIGHT,
    })

    if (isNil(box)) {
      throw new Error('missing synthetic mask box')
    }

    const sharpness = measureSharpness({ source, model, box })
    const result = blurModelToMatch({ model, alpha: pixels.alpha, sharpness })

    expect(softnessAtPoint({ field: sharpness, ...DOF_SOFT_POINT })).toBe(0)
    expect(result.blurPx).toBe(0)
    expect(result.blurTiles).toBe(0)
    expect(result.model).toBe(model)
  })
})

describe('mask defocus blur match', () => {
  it('blurs the model toward the softer source and leaves sharp tiles alone', () => {
    const { pixels, sharpness } = fixtureField()
    const before = energyAt({ pixels: pixels.model })
    const sourceEnergy = energyAt({ pixels: pixels.source })

    const result = blurModelToMatch({
      model: pixels.model,
      alpha: pixels.alpha,
      sharpness,
    })

    const after = energyAt({ pixels: result.model })
    const sharpOffset = (DOF_SHARP_POINT.y * DOF_WIDTH + DOF_SHARP_POINT.x) * 4

    expect(result.blurPx).toBe(2)
    expect(result.blurTiles).toBeGreaterThan(0)
    expect(after).toBeLessThan(before * 0.5)
    expect(Math.abs(after - sourceEnergy)).toBeLessThan(Math.abs(before - sourceEnergy))

    expect(result.model.data.subarray(sharpOffset, sharpOffset + 4)).toEqual(
      pixels.model.data.subarray(sharpOffset, sharpOffset + 4),
    )
  })

  it('returns the same bytes on repeated blur matching', () => {
    const { pixels, sharpness } = fixtureField()
    const first = blurModelToMatch({ model: pixels.model, alpha: pixels.alpha, sharpness })
    const second = blurModelToMatch({ model: pixels.model, alpha: pixels.alpha, sharpness })

    expect(first.blurPx).toBe(second.blurPx)
    expect(second.model.data.equals(first.model.data)).toBe(true)
  })
})
