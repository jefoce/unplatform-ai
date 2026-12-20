import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { MASK_COMPOSITE_FEATHER_PX, MASK_NATURAL_BUDGET_MS } from '@/core/constants'
import type { MaskCompositeReport } from '@/core/mask/composite-report'

import type { CleanUpExecutor } from '../src/server/tools/clean-up/engine'
import { compositeMaskResult } from '../src/server/tools/mask/composite'
import type { MaskMattingEdge } from '../src/server/tools/mask/matting-edge'

const SIDE = 2048
const MASK = { x: 500, y: 400, width: 1000, height: 1200 }
const OBJECT = { x: 540, y: 440, width: 920, height: 1120 }
const FEATHER_PX = MASK_COMPOSITE_FEATHER_PX

function noiseAt(x: number, y: number): number {
  return ((((x * 73856093) ^ (y * 19349663)) >>> 0) % 17) - 8
}

function sourceLayer(): Buffer {
  const data = Buffer.alloc(SIDE * SIDE * 4)

  for (let y = 0; y < SIDE; y += 1) {
    for (let x = 0; x < SIDE; x += 1) {
      const offset = (y * SIDE + x) * 4
      const noise = noiseAt(x, y)

      data[offset] = 60 + ((x * 5) % 80) + noise
      data[offset + 1] = 70 + ((y * 5) % 80) + noise
      data[offset + 2] = 90 + (((x + y) * 3) % 60) + noise
      data[offset + 3] = 255
    }
  }

  return data
}

function modelLayer(source: Buffer): Buffer {
  const data = Buffer.from(source)

  for (let offset = 0; offset < data.length; offset += 4) {
    data[offset] = Math.round((data[offset] ?? 0) * 0.84) + 22
    data[offset + 1] = Math.round((data[offset + 1] ?? 0) * 0.84) + 22
    data[offset + 2] = Math.round((data[offset + 2] ?? 0) * 0.84) + 22
  }

  for (let y = OBJECT.y; y < OBJECT.y + OBJECT.height; y += 1) {
    for (let x = OBJECT.x; x < OBJECT.x + OBJECT.width; x += 1) {
      const offset = (y * SIDE + x) * 4

      data[offset] = 220
      data[offset + 1] = 70
      data[offset + 2] = 60
    }
  }

  return data
}

async function rawPng(data: Buffer): Promise<Buffer> {
  return sharp(data, { raw: { width: SIDE, height: SIDE, channels: 4 } })
    .png()
    .toBuffer()
}

async function writeFixture(): Promise<{
  root: string
  sourceFile: string
  modelPng: Buffer
  maskPng: Buffer
}> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-blending-2k-'))
  const sourceFile = path.join(root, 'base.png')
  const source = sourceLayer()

  await fs.writeFile(sourceFile, await rawPng(source))

  const maskData = Buffer.alloc(SIDE * SIDE * 4)

  for (let y = MASK.y; y < MASK.y + MASK.height; y += 1) {
    for (let x = MASK.x; x < MASK.x + MASK.width; x += 1) {
      const offset = (y * SIDE + x) * 4

      maskData[offset] = 255
      maskData[offset + 1] = 255
      maskData[offset + 2] = 255
      maskData[offset + 3] = 255
    }
  }

  return {
    root,
    sourceFile,
    modelPng: await rawPng(modelLayer(source)),
    maskPng: await rawPng(maskData),
  }
}

const mattingEdge: MaskMattingEdge = async () => {
  const alpha = new Float32Array(SIDE * SIDE)

  for (let y = OBJECT.y; y < OBJECT.y + OBJECT.height; y += 1) {
    for (let x = OBJECT.x; x < OBJECT.x + OBJECT.width; x += 1) {
      alpha[y * SIDE + x] = 1
    }
  }

  return { alpha, modelId: 'bench-matting' }
}

const seamExecutor: CleanUpExecutor = {
  run: (input) => {
    return Promise.resolve({
      data: new Uint8ClampedArray(input.image.data),
      width: input.image.width,
      height: input.image.height,
      channels: input.image.channels,
    })
  },
}

async function timeRun(fixture: Awaited<ReturnType<typeof writeFixture>>): Promise<{
  ms: number
  report: MaskCompositeReport
}> {
  let report: MaskCompositeReport | null = null
  const start = performance.now()

  await compositeMaskResult({
    sourceFile: fixture.sourceFile,
    result: fixture.modelPng,
    masks: [{ png: fixture.maskPng }],
    featherPx: FEATHER_PX,
    isGuide: false,
    blending: 'natural',
    mattingEdge,
    seamExecutor,
    onMaskReport: (snapshot) => {
      report = snapshot
    },
  })

  const ms = performance.now() - start

  if (report === null) {
    throw new Error('mask composite report was not emitted')
  }

  return { ms, report }
}

describe('mask natural 2K runtime', () => {
  it('keeps the natural pipeline median on a 2048px fixture under budget', async () => {
    const fixture = await writeFixture()

    try {
      const runs: number[] = []
      let report: MaskCompositeReport | null = null

      for (let index = 0; index < 3; index += 1) {
        const result = await timeRun(fixture)

        runs.push(result.ms)
        report = result.report
      }

      const sorted = [...runs].sort((a, b) => {
        return a - b
      })

      const median = sorted[1] ?? 0

      expect(report?.blending).toBe('natural')
      expect(report?.edge).toBe('matting')
      expect(report?.blend).toBe('poisson')
      expect(median).toBeGreaterThan(0)
      expect(median).toBeLessThan(MASK_NATURAL_BUDGET_MS)
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  }, 60_000)
})
