import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { alphaSupportBox, maskBorderDistances } from '@/server/tools/mask/border-distance'
import { mixMaskBorder } from '@/server/tools/mask/border-mix'
import {
  mixMaskBorderSeam,
  type StructureSeamWeights,
  structureSeamWeights,
} from '@/server/tools/mask/seam-cut'

import {
  buildSeamStructureFixture,
  type SeamStructureFixture,
} from './helpers/mask-seam-structure-fixture'

interface Geometry {
  box: { left: number; top: number; width: number; height: number }
  distances: Float64Array
}

interface OutputParams {
  fixture: SeamStructureFixture
  geometry: Geometry
  output: Buffer
}

interface PixelDistanceParams {
  first: Buffer
  firstOffset: number
  second: Buffer
  secondOffset: number
}

interface WeightParams {
  geometry: Geometry
  weights: Uint8Array
  x: number
  y: number
}

interface WeightFieldParams {
  field: StructureSeamWeights
  x: number
  y: number
}

interface StructureParams {
  fixture: SeamStructureFixture
}

interface DeterminismParams {
  fixture: SeamStructureFixture
}

function geometryOf(fixture: SeamStructureFixture): Geometry {
  const box = alphaSupportBox({
    alpha: fixture.alpha,
    width: fixture.width,
    height: fixture.height,
  })

  if (isNil(box)) {
    throw new Error('seam fixture has no alpha support')
  }

  const distances = maskBorderDistances({
    alpha: fixture.alpha,
    width: fixture.width,
    height: fixture.height,
    box,
  })

  return { box, distances }
}

function pixelDistance(params: PixelDistanceParams): number {
  const { first, firstOffset, second, secondOffset } = params
  const dr = (first[firstOffset] ?? 0) - (second[secondOffset] ?? 0)
  const dg = (first[firstOffset + 1] ?? 0) - (second[secondOffset + 1] ?? 0)
  const db = (first[firstOffset + 2] ?? 0) - (second[secondOffset + 2] ?? 0)

  return Math.sqrt(dr * dr + dg * dg + db * db)
}

function weightAt(params: WeightParams): number {
  const { geometry, weights, x, y } = params

  return weights[(y - geometry.box.top) * geometry.box.width + (x - geometry.box.left)] ?? 0
}

function fieldWeight(params: WeightFieldParams): number {
  const { field, x, y } = params
  const geometry = { box: field.box, distances: new Float64Array(0) }

  return weightAt({ geometry, weights: field.weights, x, y })
}

function stripeSimilarity(params: OutputParams): number {
  const { fixture, geometry, output } = params
  const { object } = fixture
  let sum = 0
  let count = 0

  for (let y = object.top; y < object.top + object.height; y += 1) {
    for (let x = object.left; x < object.left + object.width; x += 1) {
      const boxIndex = (y - geometry.box.top) * geometry.box.width + (x - geometry.box.left)
      const distance = geometry.distances[boxIndex] ?? 0

      // The fade to one covers the outer half of the band, so seam routing is measured in the inner half.
      if (distance >= fixture.bandPx / 2) {
        continue
      }

      const offset = (y * fixture.width + x) * 4

      sum += pixelDistance({
        first: output,
        firstOffset: offset,
        second: fixture.source.data,
        secondOffset: offset,
      })

      count += 1
    }
  }

  return sum / count
}

/**
 * Mismatch-weighted blending cost: mismatch between source and model times
 * how far the output moved off the source pixel inside the border band.
 */
function ruleCost(params: OutputParams): number {
  const { fixture, geometry, output } = params
  const { width, bandPx } = fixture
  let cost = 0

  for (let y = geometry.box.top; y < geometry.box.top + geometry.box.height; y += 1) {
    for (let x = geometry.box.left; x < geometry.box.left + geometry.box.width; x += 1) {
      const index = y * width + x

      if ((fixture.alpha[index] ?? 0) === 0) {
        continue
      }

      const boxIndex = (y - geometry.box.top) * geometry.box.width + (x - geometry.box.left)
      const distance = geometry.distances[boxIndex] ?? 0

      if (distance >= bandPx / 2) {
        continue
      }

      const offset = index * 4

      const mismatch = pixelDistance({
        first: fixture.source.data,
        firstOffset: offset,
        second: fixture.model.data,
        secondOffset: offset,
      })

      const moved = pixelDistance({
        first: output,
        firstOffset: offset,
        second: fixture.source.data,
        secondOffset: offset,
      })

      cost += (mismatch / 255) * (moved / 255)
    }
  }

  return cost
}

function seamParams(fixture: SeamStructureFixture) {
  return {
    source: fixture.source,
    model: fixture.model,
    alpha: fixture.alpha,
    width: fixture.width,
    height: fixture.height,
    bandPx: fixture.bandPx,
  }
}

function assertRoutesAroundStructure(params: StructureParams): void {
  const { fixture } = params
  const geometry = geometryOf(fixture)

  const fixed = mixMaskBorder({
    source: fixture.source,
    base: fixture.base,
    alpha: fixture.alpha,
    width: fixture.width,
    height: fixture.height,
    bandPx: fixture.bandPx,
  })

  const seam = mixMaskBorderSeam({ ...seamParams(fixture), base: fixture.base })
  const fixedSimilarity = stripeSimilarity({ fixture, geometry, output: fixed })
  const seamSimilarity = stripeSimilarity({ fixture, geometry, output: seam })
  const fixedCost = ruleCost({ fixture, geometry, output: fixed })
  const seamCost = ruleCost({ fixture, geometry, output: seam })

  expect(fixedSimilarity).toBeGreaterThan(10)
  expect(seamSimilarity).toBeLessThanOrEqual(1)
  expect(fixedCost).toBeGreaterThan(0)
  expect(seamCost).toBeLessThan(fixedCost)
  expect(seamCost).toBeLessThan(fixedCost * 0.1)
}

function maxWeightStep(field: StructureSeamWeights): number {
  let maxStep = 0

  for (let row = 0; row < field.box.height; row += 1) {
    for (let column = 0; column < field.box.width; column += 1) {
      const index = row * field.box.width + column
      const weight = field.weights[index] ?? 0

      expect(weight).toBeGreaterThanOrEqual(0)
      expect(weight).toBeLessThanOrEqual(255)
      expect(255 - weight + weight).toBe(255)

      if (column + 1 < field.box.width) {
        maxStep = Math.max(maxStep, Math.abs(weight - (field.weights[index + 1] ?? 0)))
      }

      if (row + 1 < field.box.height) {
        maxStep = Math.max(
          maxStep,
          Math.abs(weight - (field.weights[index + field.box.width] ?? 0)),
        )
      }
    }
  }

  return maxStep
}

function assertMatchedSeam(params: StructureParams): void {
  const { fixture } = params
  const field = structureSeamWeights(seamParams(fixture))

  expect(field).not.toBeNull()

  if (isNil(field)) {
    return
  }

  const at = (x: number): number => {
    return fieldWeight({ field, x, y: 72 })
  }

  expect(at(159)).toBe(0)
  expect(at(144)).toBe(255)
  expect(at(152) + at(151)).toBeGreaterThan(150)
  expect(at(152) + at(151)).toBeLessThan(350)
  expect(at(152)).toBeGreaterThan(20)
  expect(at(152)).toBeLessThan(235)
  expect(at(151)).toBeGreaterThan(20)
  expect(at(151)).toBeLessThan(235)
  expect(maxWeightStep(field)).toBeLessThanOrEqual(128)
}

function assertDeterministic(params: DeterminismParams): void {
  const { fixture } = params
  const firstField = structureSeamWeights(seamParams(fixture))
  const secondField = structureSeamWeights(seamParams(fixture))

  expect(firstField).not.toBeNull()
  expect(secondField).not.toBeNull()

  if (isNil(firstField) || isNil(secondField)) {
    return
  }

  expect(Array.from(firstField.weights)).toEqual(Array.from(secondField.weights))

  const first = mixMaskBorderSeam({ ...seamParams(fixture), base: fixture.base })
  const second = mixMaskBorderSeam({ ...seamParams(fixture), base: fixture.base })

  expect(first.equals(second)).toBe(true)
}

function assertInvalidFallback(params: StructureParams): void {
  const { fixture } = params
  const base = Buffer.from(fixture.base)

  const out = mixMaskBorderSeam({
    ...seamParams(fixture),
    base,
    bandPx: Number.NaN,
  })

  expect(out.equals(base)).toBe(true)
}

describe('structure-aware Natural border seam', () => {
  it('routes the seam around a mismatched structure inside the band', () => {
    assertRoutesAroundStructure({ fixture: buildSeamStructureFixture({ isStructured: true }) })
  })

  it('passes the seam through a matched band at the nominal distance', () => {
    assertMatchedSeam({ fixture: buildSeamStructureFixture({ isStructured: false }) })
  })

  it('is deterministic for the structure seam and weights', () => {
    assertDeterministic({ fixture: buildSeamStructureFixture({ isStructured: true }) })
  })

  it('falls back to the base bytes for invalid seam inputs', () => {
    assertInvalidFallback({ fixture: buildSeamStructureFixture({ isStructured: false }) })
  })
})
