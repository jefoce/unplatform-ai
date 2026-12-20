import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { fitModelColour, type FitModelColourParams } from '@/server/tools/mask/colour-fit'

import {
  baseRaw,
  boundaryGradient,
  boundaryStep,
  CROP_DIR,
  type FixtureKind,
  maskRaw,
  modelRaw,
  WIDTH,
  writeFixture,
} from './helpers/mask-seam-fixture'
import {
  boundaryDeltaE,
  compositeRawFor,
  edgeColourDeltaE,
  noFitCompositeRaw,
  type TransportKind,
  TRANSPORTS,
  writeTransportProof,
} from './helpers/mask-transport-fixture'

const DRIFT_KINDS = ['blurred', 'textured'] as const

async function saveMetrics(name: string, value: unknown): Promise<void> {
  await fs.mkdir(CROP_DIR, { recursive: true })
  await fs.writeFile(path.join(CROP_DIR, name), JSON.stringify(value, null, 1))
}

interface DriftMetrics {
  transport: TransportKind
  kind: FixtureKind
  step: { before: number; after: number; base: number }
  seam: { before: number; after: number; base: number }
  deltaE: { before: number; after: number; base: number }
  edge: { before: number; after: number }
}

async function measureDrift(
  root: string,
  transport: TransportKind,
  kind: FixtureKind,
): Promise<DriftMetrics> {
  const source = await baseRaw(root)
  const before = await noFitCompositeRaw(root, transport)
  const after = await compositeRawFor(root, transport)

  return {
    transport,
    kind,
    step: {
      before: boundaryStep(before),
      after: boundaryStep(after),
      base: boundaryStep(source.data),
    },
    seam: {
      before: await boundaryGradient(before),
      after: await boundaryGradient(after),
      base: await boundaryGradient(source.data),
    },
    deltaE: {
      before: boundaryDeltaE(before),
      after: boundaryDeltaE(after),
      base: boundaryDeltaE(source.data),
    },
    edge: {
      before: edgeColourDeltaE(before, source.data),
      after: edgeColourDeltaE(after, source.data),
    },
  }
}

function expectDrift(metrics: DriftMetrics): void {
  expect(metrics.edge.after).toBeLessThan(metrics.edge.before)
  expect(metrics.step.after).toBeLessThanOrEqual(metrics.step.before)
  expect(metrics.seam.after).toBeLessThanOrEqual(metrics.seam.before)
  expect(metrics.deltaE.after).toBeLessThanOrEqual(metrics.deltaE.base + 5)
  expect(metrics.step.after).toBeLessThanOrEqual(metrics.step.base + 12)
  expect(metrics.seam.after).toBeLessThanOrEqual(metrics.seam.base * 1.2 + 2)

  if (metrics.kind === 'blurred') {
    expect(metrics.edge.after).toBeLessThan(1)
  }
}

describe('mask colour fit across transports', () => {
  for (const transport of TRANSPORTS) {
    it(`lowers the ${transport} mask edge colour drift`, async () => {
      for (const kind of DRIFT_KINDS) {
        const root = await writeFixture(kind)

        try {
          const metrics = await measureDrift(root, transport, kind)

          await saveMetrics(`metrics-drift-${transport}-${kind}.json`, metrics)
          expectDrift(metrics)
        } finally {
          await fs.rm(root, { recursive: true, force: true })
        }
      }
    })
  }

  it('writes before and after proof crops for every transport', async () => {
    const root = await writeFixture('blurred')

    try {
      for (const transport of TRANSPORTS) {
        await writeTransportProof(root, transport)
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })
})

function isIdentity(fitted: { gain: number; bias: number }[]): boolean {
  return fitted.every((fit) => {
    return fit.gain === 1 && fit.bias === 0
  })
}

function expectSkipped(result: ReturnType<typeof fitModelColour>): void {
  expect(isIdentity(result.fitted)).toBe(true)
  expect(result.clamped).toBe(0)
}

function tinyParams(): FitModelColourParams {
  const width = 6
  const height = 6
  const length = width * height
  const sourceData = Buffer.alloc(length * 4)
  const modelData = Buffer.alloc(length * 4)

  for (const index of sourceData.keys()) {
    const pixel = Math.floor(index / 4)
    const channel = index % 4

    if (channel === 3) {
      sourceData[index] = 255
      modelData[index] = 255
      continue
    }

    const value = 20 + (pixel % width) * 30 + channel * 7 + (pixel >= width ? 11 : 0)

    sourceData[index] = value
    modelData[index] = Math.min(255, value + 10)
  }

  return {
    source: { data: sourceData, width, height },
    model: { data: modelData, width, height },
    area: new Uint8Array(length).fill(255),
    isFullFrame: true,
    isGuide: false,
  }
}

function flatChannelParams(): FitModelColourParams {
  const width = 32
  const height = 32
  const length = width * height
  const sourceData = Buffer.alloc(length * 4)
  const modelData = Buffer.alloc(length * 4)
  const area = new Uint8Array(length)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      const offset = index * 4

      sourceData[offset] = 40 + x * 4
      sourceData[offset + 1] = 100
      sourceData[offset + 2] = 80
      sourceData[offset + 3] = 255
      modelData[offset] = 46 + Math.round(x * 4.4)
      modelData[offset + 1] = x % 2 === 0 ? 100 : 110
      modelData[offset + 2] = 84
      modelData[offset + 3] = 255

      if (x >= 12 && x < 20 && y >= 12 && y < 20) {
        area[index] = 255
      }
    }
  }

  return {
    source: { data: sourceData, width, height },
    model: { data: modelData, width, height },
    area,
    isFullFrame: true,
    isGuide: false,
  }
}

describe('mask colour fit guards', () => {
  it('skips the fit when the area covers the whole image', async () => {
    const root = await writeFixture('textured')

    try {
      const source = await baseRaw(root)
      const rawModel = await modelRaw(root)

      for (const isGuide of [false, true]) {
        const model = { ...rawModel, data: Buffer.from(rawModel.data) }
        const before = Buffer.from(model.data)
        const area = new Uint8Array(WIDTH * source.height).fill(255)

        const result = fitModelColour({
          source,
          model,
          area,
          isFullFrame: true,
          isGuide,
        })

        expectSkipped(result)
        expect(model.data.equals(before)).toBe(true)
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('skips the fit when no model pixels lie outside the mask', async () => {
    const root = await writeFixture('textured')

    try {
      const source = await baseRaw(root)
      const rawModel = await modelRaw(root)
      const area = await maskRaw(root)

      for (const isGuide of [false, true]) {
        const model = { ...rawModel, data: Buffer.from(rawModel.data) }

        for (const [index, value] of area.entries()) {
          model.data[index * 4 + 3] = value
        }

        const before = Buffer.from(model.data)

        const result = fitModelColour({
          source,
          model,
          area,
          isFullFrame: true,
          isGuide,
        })

        expectSkipped(result)
        expect(model.data.equals(before)).toBe(true)
      }
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('skips the fit on a tiny image without producing NaN', () => {
    expectSkipped(fitModelColour(tinyParams()))
  })

  it('uses a gain of one for a flat source channel', () => {
    const { fitted, clamped } = fitModelColour(flatChannelParams())

    expect(Number.isFinite(clamped)).toBe(true)
    expect(fitted[1]?.gain).toBe(1)
    expect(Number.isFinite(fitted[1]?.bias)).toBe(true)

    for (const fit of fitted) {
      expect(Number.isFinite(fit.gain)).toBe(true)
      expect(Number.isFinite(fit.bias)).toBe(true)
    }
  })
})
