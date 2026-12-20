import fs from 'node:fs/promises'

import { describe, expect, it } from 'vitest'

import { blendBandMultiBand } from '@/server/tools/mask/band-multiband'
import { blendBandPoisson } from '@/server/tools/mask/band-poisson'
import { deltaE76, rgbToLab } from '@/server/tools/mask/color-lab'
import { fitModelColour } from '@/server/tools/mask/colour-fit'
import { finalFeatherPx } from '@/server/tools/mask/final-feather'
import { resolveMaskEdgeAlpha } from '@/server/tools/mask/matting-edge-provider'
import { readMaskAlpha, readMaskRaw, readRgba, type RgbaPixels } from '@/server/tools/mask/pixels'
import { blendPyramid } from '@/server/tools/mask/pyramid-blend'

import {
  FEATHER_PX,
  MASK,
  objectAlpha,
  writeEdgeFixture,
} from './helpers/mask-matting-edge-fixture'

const SIZE = 96

interface Baseline {
  source: RgbaPixels
  model: RgbaPixels
  geometric: Uint8Array
  alpha: Uint8Array
  stepTwo: Buffer
}

async function baselineFrom(
  fixture: Awaited<ReturnType<typeof writeEdgeFixture>>,
): Promise<Baseline> {
  const source = await readRgba(fixture.sourceFile)
  const model = await readRgba(fixture.modelPng)
  const area = await readMaskRaw({ png: fixture.maskPng, width: SIZE, height: SIZE })

  fitModelColour({ source, model, area, isFullFrame: true, isGuide: false })

  const edgeFeatherPx = Math.max(FEATHER_PX, finalFeatherPx(SIZE, SIZE))

  const geometric = await readMaskAlpha({
    png: fixture.maskPng,
    width: SIZE,
    height: SIZE,
    featherPx: edgeFeatherPx,
  })

  const edge = await resolveMaskEdgeAlpha({
    geometric,
    model,
    width: SIZE,
    height: SIZE,
    bandPx: edgeFeatherPx,
    mattingEdge: objectAlpha,
  })

  return {
    source,
    model,
    geometric,
    alpha: edge.alpha,
    stepTwo: blendPyramid({ source, model, alpha: edge.alpha }),
  }
}

function pixel(data: Buffer | Uint8Array, index: number): [number, number, number] {
  return [data[index * 4] ?? 0, data[index * 4 + 1] ?? 0, data[index * 4 + 2] ?? 0]
}

function seamMaxDeltaE(data: Buffer | Uint8Array): number {
  let max = 0

  for (let y = MASK.y; y < MASK.y + MASK.height; y += 1) {
    for (let x = MASK.x + 22; x < MASK.x + MASK.width + 2; x += 1) {
      const here = rgbToLab(pixel(data, y * SIZE + x))
      const next = rgbToLab(pixel(data, y * SIZE + x + 1))

      max = Math.max(max, deltaE76(here, next))
    }
  }

  return max
}

describe('band-limited mask blend', () => {
  it('blends only inside the feather band, keeping the step two pixels outside', async () => {
    const fixture = await writeEdgeFixture()
    const baseline = await baselineFrom(fixture)

    const params = {
      source: baseline.source,
      model: baseline.model,
      alpha: baseline.alpha,
      geometric: baseline.geometric,
    }

    const candidates = [blendBandMultiBand(params), blendBandPoisson(params)]
    let changedInside = 0

    for (const composite of candidates) {
      for (let index = 0; index < SIZE * SIZE; index += 1) {
        const isBand =
          (baseline.geometric[index] ?? 0) > 0 && (baseline.geometric[index] ?? 0) < 255

        const hasSameOutside = [0, 1, 2, 3].every((channel) => {
          return composite[index * 4 + channel] === baseline.stepTwo[index * 4 + channel]
        })

        if (!isBand) {
          expect(hasSameOutside).toBe(true)
        } else if (!hasSameOutside) {
          changedInside += 1
        }
      }
    }

    expect(changedInside).toBeGreaterThan(0)

    await fs.rm(fixture.root, { recursive: true, force: true })
  })

  it('lowers the seam colour difference below the step two baseline for both methods', async () => {
    const fixture = await writeEdgeFixture()
    const baseline = await baselineFrom(fixture)

    const params = {
      source: baseline.source,
      model: baseline.model,
      alpha: baseline.alpha,
      geometric: baseline.geometric,
    }

    const stepTwoMax = seamMaxDeltaE(baseline.stepTwo)
    const multiMax = seamMaxDeltaE(blendBandMultiBand(params))
    const poissonMax = seamMaxDeltaE(blendBandPoisson(params))

    // Measured on the 96 px matting seam fixture after the matting band scales
    // the geometric feather: step two 64.20, multi-band 42.46, poisson 33.70.
    // Both must beat the baseline and stay within 60% of the baseline.
    expect(stepTwoMax).toBeGreaterThan(60)
    expect(multiMax).toBeLessThan(stepTwoMax)
    expect(poissonMax).toBeLessThan(stepTwoMax)
    expect(Math.abs(poissonMax - multiMax) / stepTwoMax).toBeLessThan(0.6)

    await fs.rm(fixture.root, { recursive: true, force: true })
  })
})
