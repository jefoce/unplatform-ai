import { describe, expect, it } from 'vitest'

import { alphaSupportBox, maskBorderDistances } from '@/server/tools/mask/border-distance'
import { structureSeamWeights, type StructureSeamWeights } from '@/server/tools/mask/seam-cut'

import { buildSeamStructureFixture } from './helpers/mask-seam-structure-fixture'

interface StepCheckParams {
  alpha: Uint8Array
  width: number
  height: number
  bandPx: number
  weights: StructureSeamWeights
}

function maxBandEndStep(params: StepCheckParams): number {
  const { alpha, width, height, bandPx, weights } = params
  const box = alphaSupportBox({ alpha, width, height })

  if (box === null) {
    throw new Error('missing band end fixture box')
  }

  const distances = maskBorderDistances({ alpha, width, height, box })
  let maxStep = 0

  for (let y = 0; y < box.height; y += 1) {
    for (let x = 0; x < box.width; x += 1) {
      const index = y * box.width + x
      const distance = distances[index] ?? 0
      const weight = weights.weights[index] ?? 0
      const nextX = x + 1

      if (nextX < box.width) {
        const nextDistance = distances[index + 1] ?? 0
        const nextWeight = weights.weights[index + 1] ?? 0
        const crosses = (distance < bandPx && nextDistance >= bandPx) || (nextDistance < bandPx && distance >= bandPx)

        if (crosses) {
          maxStep = Math.max(maxStep, Math.abs(weight - nextWeight))
        }
      }

      const nextY = y + 1

      if (nextY < box.height) {
        const nextIndex = index + box.width
        const nextDistance = distances[nextIndex] ?? 0
        const nextWeight = weights.weights[nextIndex] ?? 0
        const crosses = (distance < bandPx && nextDistance >= bandPx) || (nextDistance < bandPx && distance >= bandPx)

        if (crosses) {
          maxStep = Math.max(maxStep, Math.abs(weight - nextWeight))
        }
      }
    }
  }

  return maxStep
}

describe('mask seam band end', () => {
  it('reaches the model weight without a step at the local band end', () => {
    const fixture = buildSeamStructureFixture({ isStructured: false })
    const weights = structureSeamWeights({
      source: fixture.source,
      model: fixture.model,
      alpha: fixture.alpha,
      width: fixture.width,
      height: fixture.height,
      bandPx: fixture.bandPx,
    })

    expect(weights).not.toBeNull()

    if (weights === null) {
      return
    }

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
    const fixture = buildSeamStructureFixture({ isStructured: false })
    const box = alphaSupportBox({ alpha: fixture.alpha, width: fixture.width, height: fixture.height })

    if (box === null) {
      throw new Error('missing narrow band fixture box')
    }

    const bandField = {
      box,
      basePx: fixture.bandPx,
      maxPx: fixture.bandPx * 3,
      values: new Uint16Array(box.width * box.height).fill(fixture.bandPx),
    }
    const weights = structureSeamWeights({
      source: fixture.source,
      model: fixture.model,
      alpha: fixture.alpha,
      width: fixture.width,
      height: fixture.height,
      bandPx: fixture.bandPx,
      bandField,
    })

    expect(weights).not.toBeNull()

    if (weights === null) {
      return
    }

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
