import { describe, expect, it } from 'vitest'

import type { BandWidthField } from '@/server/tools/mask/band-width'
import { alphaSupportBox, maskBorderDistances } from '@/server/tools/mask/border-distance'
import { type StructureSeamWeights, structureSeamWeights } from '@/server/tools/mask/seam-cut'

import { buildSeamStructureFixture } from './helpers/mask-seam-structure-fixture'

interface CrossingStepParams {
  distances: Float64Array
  weights: Uint8Array
  first: number
  second: number
  bandPx: number
}

interface StepCheckParams {
  alpha: Uint8Array
  width: number
  height: number
  bandPx: number
  weights: StructureSeamWeights
}

interface FixtureWeightsParams {
  bandField?: BandWidthField | null
}

function crossingStep(params: CrossingStepParams): number {
  const { distances, weights, first, second, bandPx } = params
  const isFirstInside = (distances[first] ?? 0) < bandPx
  const isSecondInside = (distances[second] ?? 0) < bandPx

  if (isFirstInside === isSecondInside) {
    return 0
  }

  return Math.abs((weights[first] ?? 0) - (weights[second] ?? 0))
}

function maxBandEndStep(params: StepCheckParams): number {
  const { alpha, width, height, bandPx, weights } = params
  const box = alphaSupportBox({ alpha, width, height })

  if (box === null) {
    throw new Error('missing band end fixture box')
  }

  const distances = maskBorderDistances({ alpha, width, height, box })
  const mapWeights = weights.weights
  let maxStep = 0

  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const index = y * box.width + x

      if (x + 1 < box.width) {
        const step = crossingStep({
          distances,
          weights: mapWeights,
          first: index,
          second: index + 1,
          bandPx,
        })

        maxStep = Math.max(maxStep, step)
      }

      if (y + 1 < box.height) {
        const next = index + box.width

        const step = crossingStep({
          distances,
          weights: mapWeights,
          first: index,
          second: next,
          bandPx,
        })

        maxStep = Math.max(maxStep, step)
      }
    }
  }

  return maxStep
}

function fixtureWeights(params: FixtureWeightsParams): {
  fixture: ReturnType<typeof buildSeamStructureFixture>
  weights: StructureSeamWeights
} {
  const { bandField } = params
  const fixture = buildSeamStructureFixture({ isStructured: false })

  const weights = structureSeamWeights({
    source: fixture.source,
    model: fixture.model,
    alpha: fixture.alpha,
    width: fixture.width,
    height: fixture.height,
    bandPx: fixture.bandPx,
    bandField,
  })

  if (weights === null) {
    throw new Error('missing seam weights')
  }

  return { fixture, weights }
}

describe('mask seam band end', () => {
  it('reaches the model weight without a step at the local band end', () => {
    const { fixture, weights } = fixtureWeights({})

    const maxStep = maxBandEndStep({
      alpha: fixture.alpha,
      width: fixture.width,
      height: fixture.height,
      bandPx: fixture.bandPx,
      weights,
    })

    expect(maxStep).toBeLessThanOrEqual(8)
  })

  it('reaches the model weight without a step when the local band is narrower than the widest band', () => {
    const base = buildSeamStructureFixture({ isStructured: false })
    const box = alphaSupportBox({ alpha: base.alpha, width: base.width, height: base.height })

    if (box === null) {
      throw new Error('missing narrow band fixture box')
    }

    const bandField: BandWidthField = {
      box,
      basePx: base.bandPx,
      maxPx: base.bandPx * 3,
      values: new Uint16Array(box.width * box.height).fill(base.bandPx),
    }

    const { fixture, weights } = fixtureWeights({ bandField })

    const maxStep = maxBandEndStep({
      alpha: fixture.alpha,
      width: fixture.width,
      height: fixture.height,
      bandPx: fixture.bandPx,
      weights,
    })

    expect(maxStep).toBeLessThanOrEqual(8)
  })
})
