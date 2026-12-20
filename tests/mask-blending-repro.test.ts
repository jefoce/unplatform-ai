import fs from 'node:fs/promises'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { MASK_SEAM } from '@/core/constants'
import { maskCompositeDetailLine, MaskCompositeReportSchema } from '@/core/mask/composite-report'
import { deltaE76, rgbToLab } from '@/server/tools/mask/color-lab'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import { buildBandAlpha, maskBandPx } from '@/server/tools/mask/mask-band'
import type { MaskMattingEdge } from '@/server/tools/mask/matting-edge'
import type { RgbaPixels } from '@/server/tools/mask/pixels'
import type { FinalMaskDebug } from '@/server/tools/mask/post-process'
import { measureSeam } from '@/server/tools/mask/seam-metric'

import {
  readReproPixels,
  REPRO_FEATHER_PX,
  REPRO_OBJECT,
  REPRO_SHIFT,
  REPRO_SIZE,
  type ReproFixture,
  writeReproFixture,
} from './helpers/mask-blending-repro-fixture'

function pixelLab(pixels: RgbaPixels, x: number, y: number) {
  const offset = (y * pixels.width + x) * 4

  return rgbToLab([
    pixels.data[offset] ?? 0,
    pixels.data[offset + 1] ?? 0,
    pixels.data[offset + 2] ?? 0,
  ])
}

function boundaryStep(pixels: RgbaPixels): { deltaE: number; lGradient: number } {
  const x = REPRO_SHIFT.x
  const y = Math.floor(REPRO_SHIFT.y + REPRO_SHIFT.height / 2)
  const before = pixelLab(pixels, x - 1, y)
  const after = pixelLab(pixels, x, y)

  return { deltaE: deltaE76(before, after), lGradient: Math.abs(after.l - before.l) }
}

function hardComposite(source: RgbaPixels, model: RgbaPixels): RgbaPixels {
  const data = Buffer.from(source.data)

  for (let y = REPRO_SHIFT.y; y < REPRO_SHIFT.y + REPRO_SHIFT.height; y += 1) {
    for (let x = REPRO_SHIFT.x; x < REPRO_SHIFT.x + REPRO_SHIFT.width; x += 1) {
      const offset = (y * REPRO_SIZE + x) * 4

      model.data.copy(data, offset, offset, offset + 4)
    }
  }

  return { data, width: REPRO_SIZE, height: REPRO_SIZE }
}

function shiftMask(): Uint8Array {
  const mask = new Uint8Array(REPRO_SIZE * REPRO_SIZE)

  for (let y = REPRO_SHIFT.y; y < REPRO_SHIFT.y + REPRO_SHIFT.height; y += 1) {
    for (let x = REPRO_SHIFT.x; x < REPRO_SHIFT.x + REPRO_SHIFT.width; x += 1) {
      mask[y * REPRO_SIZE + x] = 255
    }
  }

  return mask
}

const zeroMattingEdge: MaskMattingEdge = async (params) => {
  return {
    alpha: new Float32Array(params.pixels.width * params.pixels.height),
    modelId: 'zero-matting',
  }
}

interface CompositeOutcome {
  report: ReturnType<typeof MaskCompositeReportSchema.parse>
  png: Buffer
  debug: FinalMaskDebug | null
}

async function compositeRepro(
  fixture: ReproFixture,
  mattingEdge: MaskMattingEdge,
): Promise<CompositeOutcome> {
  let report: ReturnType<typeof MaskCompositeReportSchema.parse> | null = null
  let debug: FinalMaskDebug | null = null

  const png = await compositeMaskResult({
    sourceFile: fixture.sourceFile,
    result: fixture.modelPng,
    masks: [{ png: fixture.maskPng }],
    featherPx: REPRO_FEATHER_PX,
    isGuide: true,
    blending: 'natural',
    mattingEdge,
    onMaskReport: (snapshot) => {
      report = MaskCompositeReportSchema.parse(snapshot)
    },
    onMaskDebug: (snapshot) => {
      debug = snapshot
    },
  })

  if (report === null) {
    throw new Error('mask composite report was not emitted')
  }

  return { report, png, debug }
}

async function readPng(png: Buffer): Promise<RgbaPixels> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

  return { data, width: info.width, height: info.height }
}

describe('mask band width and falloff', () => {
  it('scales the band with the region short side, min 24 px and max margin', () => {
    // Measured: 5% of 1000 is 50; small regions hit 24; margin caps the rest.
    expect(maskBandPx({ shortSide: 1000, marginPx: 80 })).toBe(50)
    expect(maskBandPx({ shortSide: 600, marginPx: 80 })).toBe(30)
    expect(maskBandPx({ shortSide: 200, marginPx: 50 })).toBe(24)
    expect(maskBandPx({ shortSide: 100, marginPx: 8 })).toBe(8)
    expect(maskBandPx({ shortSide: 100, marginPx: 16 })).toBe(16)
  })

  it('uses a smoothstep falloff inside the band and keeps thin content opaque', () => {
    const width = 120
    const height = 120
    const core = new Uint8Array(width * height)

    for (let y = 30; y < 90; y += 1) {
      for (let x = 30; x < 90; x += 1) {
        core[y * width + x] = 1
      }
    }

    const alpha = buildBandAlpha({ core, width, height, bandPx: 20 })
    const row = 60

    expect(alpha[row * width + 30]).toBe(0)
    expect(alpha[row * width + 31]).toBeLessThan(20)
    // Smoothstep at half band is 0.5 (128), at quarter band 0.156 (40), below linear 64.
    expect(alpha[row * width + 40]).toBeGreaterThan(110)
    expect(alpha[row * width + 40]).toBeLessThan(150)
    expect(alpha[row * width + 35]).toBeLessThan(64)
    expect(alpha[row * width + 50]).toBe(255)

    const line = new Uint8Array(width * height)

    for (let x = 5; x < 115; x += 1) {
      line[60 * width + x] = 1
    }

    const thin = buildBandAlpha({ core: line, width, height, bandPx: 20 })

    expect(thin[60 * width + 100]).toBe(255)
  })
})

describe('mask blending repro fixtures', () => {
  it('blends a rectangle colour shift with a smooth background difference band', async () => {
    const fixture = await writeReproFixture('sky')

    try {
      const { source, model } = await readReproPixels(fixture)
      const beforePixels = hardComposite(source, model)
      const beforeStep = boundaryStep(beforePixels)

      const beforeSeam = measureSeam({
        composite: beforePixels,
        source,
        mask: shiftMask(),
        ringPx: MASK_SEAM.ring,
      })

      const outcome = await compositeRepro(fixture, zeroMattingEdge)
      const composite = await readPng(outcome.png)
      const afterStep = boundaryStep(composite)

      const afterSeam = measureSeam({
        composite,
        source,
        mask: shiftMask(),
        ringPx: MASK_SEAM.ring,
      })

      // Measured on the 512 px fixture: before step 8.26 deltaE and seam 7.80,
      // after step 0 and seam 0.27 below the 0.75 threshold.
      expect(beforeStep.deltaE).toBeGreaterThan(7)
      expect(beforeSeam).toBeGreaterThan(MASK_SEAM.deltaE)
      expect(afterStep.deltaE).toBe(0)
      expect(afterStep.lGradient).toBe(0)
      expect(afterSeam).toBeLessThan(MASK_SEAM.deltaE)

      expect(outcome.report).toMatchObject({
        blending: 'natural',
        edge: 'difference',
        blend: 'poisson',
        color: 'matched',
        seam: 'clear',
      })

      expect(maskCompositeDetailLine(outcome.report)).toBe(
        'Edge: difference · Blend: poisson · Color: matched · Seam: clear',
      )

      expect(outcome.debug?.featherPx).toBe(24)
      expect(outcome.debug?.marginPx).toBe(25)
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})

describe('mask blending repro matting paths', () => {
  it('keeps matting when the region carries a foreground subject', async () => {
    const fixture = await writeReproFixture('subject')

    try {
      const { source, model } = await readReproPixels(fixture)
      const beforeStep = boundaryStep(hardComposite(source, model))

      const outcome = await compositeRepro(fixture, async () => {
        return { alpha: fixture.objectAlpha, modelId: 'object-matting' }
      })

      const composite = await readPng(outcome.png)
      const afterStep = boundaryStep(composite)

      expect(beforeStep.deltaE).toBeGreaterThan(7)
      expect(afterStep.deltaE).toBe(0)

      expect(outcome.report).toMatchObject({
        blending: 'natural',
        edge: 'matting',
        edgeModel: 'object-matting',
        blend: 'poisson',
        color: 'matched',
        seam: 'clear',
      })

      const cx = REPRO_OBJECT.x + Math.floor(REPRO_OBJECT.width / 2)
      const cy = REPRO_OBJECT.y + Math.floor(REPRO_OBJECT.height / 2)
      const objectPixel = pixelLab(composite, cx, cy)

      expect(objectPixel.l).toBeGreaterThan(85)
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })

  it('skips matting when foreground coverage is below the threshold', async () => {
    const fixture = await writeReproFixture('sky')

    try {
      const outcome = await compositeRepro(fixture, async (params) => {
        const alpha = new Float32Array(params.pixels.width * params.pixels.height)

        for (let y = 10; y < 20; y += 1) {
          for (let x = 10; x < 20; x += 1) {
            alpha[y * params.pixels.width + x] = 1
          }
        }

        return { alpha, modelId: 'tiny-matting' }
      })

      expect(outcome.report.edge).toBe('difference')
      expect(outcome.report.seam).toBe('clear')
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})
