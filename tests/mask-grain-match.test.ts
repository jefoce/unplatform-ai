import fs from 'node:fs/promises'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { type MaskCompositeReport, MaskCompositeReportSchema } from '@/core/mask/composite-report'
import { blendBandPoisson } from '@/server/tools/mask/band-poisson'
import { deltaE76, rgbToLab } from '@/server/tools/mask/color-lab'
import { fitModelColour } from '@/server/tools/mask/colour-fit'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import { finalFeatherPx } from '@/server/tools/mask/final-feather'
import { matchMaskGrain } from '@/server/tools/mask/grain-match'
import { measureMaskTexture, measureRingTexture } from '@/server/tools/mask/grain-metrics'
import { readMaskAlpha, readMaskRaw, type RgbaPixels } from '@/server/tools/mask/pixels'

import {
  fixtureModel,
  GRAIN_FEATHER_PX,
  GRAIN_HEIGHT,
  GRAIN_MASK,
  GRAIN_WIDTH,
  type GrainFixture,
  readGrainFixturePixels,
  writeGrainFixture,
} from './helpers/mask-grain-fixture'

function rgbAt(data: Buffer, x: number, y: number): [number, number, number] {
  const offset = (y * GRAIN_WIDTH + x) * 4

  return [data[offset] ?? 0, data[offset + 1] ?? 0, data[offset + 2] ?? 0]
}

async function rawRgba(data: Buffer): Promise<Buffer> {
  const png = await sharp(data, { raw: { width: GRAIN_WIDTH, height: GRAIN_HEIGHT, channels: 4 } })
    .png()
    .toBuffer()

  return Buffer.from(await sharp(png).ensureAlpha().raw().toBuffer())
}

async function compositeRaw(fixture: GrainFixture): Promise<{
  raw: Buffer
  report: MaskCompositeReport | null
}> {
  let report: MaskCompositeReport | null = null

  const png = await compositeMaskResult({
    sourceFile: fixture.sourceFile,
    result: await fs.readFile(fixture.modelFile),
    masks: [{ png: await fs.readFile(fixture.maskFile) }],
    featherPx: GRAIN_FEATHER_PX,
    isGuide: false,
    onMaskReport: (snapshot) => {
      report = snapshot
    },
  })

  return { raw: Buffer.from(await sharp(png).ensureAlpha().raw().toBuffer()), report }
}

async function stepThreeRaw(fixture: GrainFixture): Promise<{
  raw: Buffer
  source: RgbaPixels
  mask: Uint8Array
}> {
  const { source, model } = await readGrainFixturePixels(fixture)

  const maskPng = await fs.readFile(fixture.maskFile)
  const area = await readMaskRaw({ png: maskPng, width: GRAIN_WIDTH, height: GRAIN_HEIGHT })

  fitModelColour({ source, model, area, isFullFrame: true, isGuide: false })

  const edgeFeatherPx = Math.max(GRAIN_FEATHER_PX, finalFeatherPx(GRAIN_WIDTH, GRAIN_HEIGHT))

  const mask = await readMaskAlpha({
    png: maskPng,
    width: GRAIN_WIDTH,
    height: GRAIN_HEIGHT,
    featherPx: edgeFeatherPx,
  })

  const blended = blendBandPoisson({ source, model, alpha: mask, geometric: mask })

  return { raw: await rawRgba(blended), source, mask }
}

async function blurredSeamMax(raw: Buffer): Promise<number> {
  const blurred = Buffer.from(
    await sharp(raw, { raw: { width: GRAIN_WIDTH, height: GRAIN_HEIGHT, channels: 4 } })
      .blur(2)
      .ensureAlpha()
      .raw()
      .toBuffer(),
  )

  let max = 0

  for (let y = GRAIN_MASK.y; y < GRAIN_MASK.y + GRAIN_MASK.height; y += 1) {
    for (let x = 40; x < 82; x += 1) {
      const here = rgbToLab(rgbAt(blurred, x, y))
      const next = rgbToLab(rgbAt(blurred, x + 1, y))

      max = Math.max(max, deltaE76(here, next))
    }
  }

  return max
}

async function expectNoisyMatch(fixture: GrainFixture): Promise<void> {
  const step3 = await stepThreeRaw(fixture)
  const after = await compositeRaw(fixture)
  const report = requiredReport(after.report)
  const grain = report.grain

  expect(grain).toEqual({
    isMatched: true,
    sourceNoise: 15.541,
    sourceSharpness: 12.421,
    modelNoise: 0,
    modelSharpness: 0,
    grainSigma: 24.089,
    sharpenAmount: 0.8,
  })

  expect(MaskCompositeReportSchema.parse(report).grain?.isMatched).toBe(true)

  const ring = measureRingTexture({
    source: step3.source,
    mask: step3.mask,
    width: GRAIN_WIDTH,
    height: GRAIN_HEIGHT,
  })

  // Measure the opaque core inside the 8 px smoothstep band.
  const coreMask = new Uint8Array(GRAIN_WIDTH * GRAIN_HEIGHT)

  for (let y = GRAIN_MASK.y + 8; y < GRAIN_MASK.y + GRAIN_MASK.height - 8; y += 1) {
    for (let x = GRAIN_MASK.x + 8; x < GRAIN_MASK.x + GRAIN_MASK.width - 8; x += 1) {
      coreMask[y * GRAIN_WIDTH + x] = 255
    }
  }

  const insideBefore = measureMaskTexture({
    pixels: { data: step3.raw, width: GRAIN_WIDTH, height: GRAIN_HEIGHT },
    mask: coreMask,
  })

  const insideAfter = measureMaskTexture({
    pixels: { data: after.raw, width: GRAIN_WIDTH, height: GRAIN_HEIGHT },
    mask: coreMask,
  })

  const noiseMismatchBefore = Math.abs(ring.noise - insideBefore.noise)
  const noiseMismatchAfter = Math.abs(ring.noise - insideAfter.noise)
  const sharpMismatchBefore = Math.abs(ring.sharpness - insideBefore.sharpness)
  const sharpMismatchAfter = Math.abs(ring.sharpness - insideAfter.sharpness)

  expect(noiseMismatchAfter).toBeLessThan(noiseMismatchBefore)
  expect(sharpMismatchAfter).toBeLessThan(sharpMismatchBefore)
  // Smoothstep band includes the model core edge noise; 15.4 -> 0.84 deltaE.
  expect(noiseMismatchAfter).toBeLessThan(1)
  expect(sharpMismatchAfter).toBeLessThan(0.5)

  const seamBefore = await blurredSeamMax(step3.raw)
  const seamAfter = await blurredSeamMax(after.raw)

  // Smoothstep peak slope offsets the grain seam on the 8 px fixture band.
  expect(seamAfter).toBeLessThan(seamBefore * 1.01)
  expect(seamBefore).toBeCloseTo(18.43, 1)
  expect(seamAfter).toBeCloseTo(18.48, 1)
}

async function expectCleanFixtureSkipped(): Promise<void> {
  const fixture = await writeGrainFixture(false)

  try {
    const step3 = await stepThreeRaw(fixture)
    const first = await compositeRaw(fixture)
    const second = await compositeRaw(fixture)
    const report = requiredReport(first.report)

    expect(report.grain).toEqual({
      isMatched: false,
      skipReason: 'clean-source',
      sourceNoise: 0,
      sourceSharpness: 0,
      modelNoise: 0,
      modelSharpness: 0,
      grainSigma: 0,
      sharpenAmount: 0,
    })

    expect(first.raw.equals(step3.raw)).toBe(true)
    expect(second.raw.equals(first.raw)).toBe(true)
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true })
  }
}

async function expectSeedRepeatAndVariation(): Promise<void> {
  const fixture = await writeGrainFixture(true)

  try {
    const { source, model } = await readGrainFixturePixels(fixture)
    const base = Buffer.from(model.data)
    const firstModel = fixtureModel(base, model)
    const secondModel = fixtureModel(base, model)
    const otherModel = fixtureModel(base, model)
    const maskPng = await fs.readFile(fixture.maskFile)

    const mask = await readMaskAlpha({
      png: maskPng,
      width: GRAIN_WIDTH,
      height: GRAIN_HEIGHT,
      featherPx: GRAIN_FEATHER_PX,
    })

    const first = matchMaskGrain({ source, model: firstModel, mask, seed: 7 })
    const second = matchMaskGrain({ source, model: secondModel, mask, seed: 7 })
    const other = matchMaskGrain({ source, model: otherModel, mask, seed: 8 })

    expect(firstModel.data.equals(secondModel.data)).toBe(true)
    expect(first).toEqual(second)
    expect(otherModel.data.equals(firstModel.data)).toBe(false)
    expect(other.grainSigma).toBe(first.grainSigma)
    expect(firstModel.data[3]).toBe(255)
  } finally {
    await fs.rm(fixture.root, { recursive: true, force: true })
  }
}

function expectTinyMaskSkipped(): void {
  const width = 16
  const height = 16
  const source = Buffer.alloc(width * height * 4)
  const model = Buffer.alloc(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    const offset = index * 4

    source[offset] = (index * 37) % 255
    source[offset + 1] = (index * 53) % 255
    source[offset + 2] = (index * 71) % 255
    source[offset + 3] = 255
    model[offset] = 120
    model[offset + 1] = 60
    model[offset + 2] = 40
    model[offset + 3] = 255
  }

  const mask = new Uint8Array(width * height)

  for (let y = 4; y < 8; y += 1) {
    for (let x = 4; x < 8; x += 1) {
      mask[y * width + x] = 255
    }
  }

  const modelPixels: RgbaPixels = { data: Buffer.from(model), width, height }

  const report = matchMaskGrain({
    source: { data: source, width, height },
    model: modelPixels,
    mask,
    seed: 1,
  })

  expect(report).toEqual({
    isMatched: false,
    skipReason: 'tiny-mask',
    sourceNoise: 0,
    sourceSharpness: 0,
    modelNoise: 0,
    modelSharpness: 0,
    grainSigma: 0,
    sharpenAmount: 0,
  })

  expect(modelPixels.data.equals(model)).toBe(true)
}

describe('grain and sharpness match', () => {
  it('matches noisy texture inside the mask and lowers edge colour difference vs step three', async () => {
    const fixture = await writeGrainFixture(true)

    try {
      await expectNoisyMatch(fixture)
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })

  it('skips clean synthetic sources without changing pixels', expectCleanFixtureSkipped)

  it('repeats identical pixels for the same seed and changes for another seed', () => {
    return expectSeedRepeatAndVariation()
  })

  it('leaves tiny masks untouched', () => {
    expectTinyMaskSkipped()
  })
})

function requiredReport(report: MaskCompositeReport | null): MaskCompositeReport {
  if (report === null) {
    throw new Error('mask composite report was not emitted')
  }

  return report
}
