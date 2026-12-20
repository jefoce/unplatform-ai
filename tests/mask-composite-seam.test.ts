import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { isOneOf } from '@/core/guards'
import { fitModelColour } from '@/server/tools/mask/colour-fit'

import {
  baseRaw,
  boundaryGradient,
  boundaryStep,
  compositeRaw,
  CROP_DIR,
  finalAlpha,
  FIXTURE_KINDS,
  type FixtureKind,
  maskRaw,
  modelRaw,
  pixelAt,
  WIDTH,
  writeCrops,
  writeFixture,
} from './helpers/mask-seam-fixture'

const SEAM_KINDS = ['blurred', 'textured', 'lift'] as const
const SMOOTH_KINDS = ['blurred', 'lift'] as const
const FIT_KINDS = ['blurred', 'textured', 'lift'] as const

function countOutsideDiff(composite: Buffer, source: Buffer, alpha: Uint8Array): number {
  let differing = 0

  for (const [index, value] of alpha.entries()) {
    if (value !== 0) {
      continue
    }

    const x = index % WIDTH
    const y = (index - x) / WIDTH

    if (!isSamePixel(composite, source, x, y)) {
      differing += 1
    }
  }

  return differing
}

function isSamePixel(first: Buffer, second: Buffer, x: number, y: number): boolean {
  const [r, g, b] = pixelAt(first, x, y)
  const [br, bg, bb] = pixelAt(second, x, y)

  return r === br && g === bg && b === bb
}

async function saveMetrics(name: string, value: unknown): Promise<void> {
  await fs.mkdir(CROP_DIR, { recursive: true })
  await fs.writeFile(path.join(CROP_DIR, name), JSON.stringify(value, null, 1))
}

interface BoundaryMetrics {
  seam: number
  base: number
  ratio: number
  step: number
  baseStep: number
  crops: string[]
}

/**
 * Seam metric on the blurred scanline plus the raw one-pixel step at the edge.
 */
async function measureBoundary(root: string, kind: FixtureKind): Promise<BoundaryMetrics> {
  const composite = await compositeRaw(root)
  const source = await baseRaw(root)
  const seam = await boundaryGradient(composite)
  const base = await boundaryGradient(source.data)

  return {
    seam,
    base,
    ratio: seam / Math.max(base, 0.001),
    step: boundaryStep(composite),
    baseStep: boundaryStep(source.data),
    crops: await writeCrops(root, kind),
  }
}

describe('mask composite seams', () => {
  for (const kind of SEAM_KINDS) {
    it(`keeps the ${kind} boundary within the base gradient`, async () => {
      const root = await writeFixture(kind)

      try {
        const metrics = await measureBoundary(root, kind)

        await saveMetrics(`metrics-${kind}.json`, { kind, ...metrics })

        expect(metrics.seam).toBeLessThanOrEqual(metrics.base * 1.2 + 1)

        if (isOneOf(SMOOTH_KINDS, kind)) {
          // Smoothstep peaks at 1.5x the linear slope: 12 * 1.5 / 8 px band = 3 levels.
          expect(metrics.step).toBeLessThanOrEqual(metrics.baseStep + 2)
        }
      } finally {
        await fs.rm(root, { recursive: true, force: true })
      }
    })

    it(`keeps the ${kind} pixels outside the feather byte-identical`, async () => {
      const root = await writeFixture(kind)

      try {
        const composite = await compositeRaw(root)
        const source = await baseRaw(root)
        const alpha = await finalAlpha(root)

        expect(countOutsideDiff(composite, source.data, alpha)).toBe(0)
      } finally {
        await fs.rm(root, { recursive: true, force: true })
      }
    })
  }

  it('ignores a large changed region when fitting colour', async () => {
    const root = await writeFixture('outlier')

    try {
      const { fitted, clamped } = fitModelColour({
        source: await baseRaw(root),
        model: await modelRaw(root),
        area: await maskRaw(root),
        isFullFrame: true,
        isGuide: true,
      })

      const expectedGain = 1 / 1.1
      const expectedBias = -5 / 1.1

      await saveMetrics('metrics-fit-outlier.json', { kind: 'outlier', fitted, clamped })

      expect(clamped).toBe(0)

      for (const fit of fitted) {
        expect(Math.abs(fit.gain - expectedGain)).toBeLessThan(0.05)
        expect(Math.abs(fit.bias - expectedBias)).toBeLessThan(3)
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('fits the model colour on unchanged pixels only, without a clamp', async () => {
    for (const kind of FIT_KINDS) {
      const root = await writeFixture(kind)

      try {
        const { fitted, clamped } = fitModelColour({
          source: await baseRaw(root),
          model: await modelRaw(root),
          area: await maskRaw(root),
          isFullFrame: true,
          isGuide: true,
        })

        await saveMetrics(`metrics-fit-${kind}.json`, { kind, fitted, clamped })

        expect(clamped).toBe(0)

        for (const fit of fitted) {
          expect(fit.gain).toBeGreaterThan(0.5)
          expect(fit.gain).toBeLessThan(2)
          expect(Math.abs(fit.bias)).toBeLessThan(40)
        }
      } finally {
        await fs.rm(root, { recursive: true, force: true })
      }
    }
  })

  it('covers every fixture kind', () => {
    expect(FIXTURE_KINDS).toHaveLength(4)
  })
})
