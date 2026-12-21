import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { maskCompositeDetailLine, type MaskCompositeReport } from '@/core/mask/composite-report'
import { maskBounds } from '@/core/tools/mask/masks'
import type { ModelAlignment } from '@/server/tools/mask/align-config'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import { finalFeatherPx } from '@/server/tools/mask/final-feather'
import { pixelBox, readModelLayer } from '@/server/tools/mask/model-layer'
import { readMaskAlpha, readMaskRaw, readRgba } from '@/server/tools/mask/pixels'
import { blendPyramid } from '@/server/tools/mask/pyramid-blend'

import {
  ALIGN_FIXTURE_HEIGHT,
  ALIGN_FIXTURE_WIDTH,
  maskPng,
  rgbaPng,
  shiftedModel,
  sourceTexture,
} from './helpers/mask-align-fixture'

interface CompositeFixture {
  root: string
  sourceFile: string
  modelPng: Buffer
  maskPng: Buffer
}

interface CompositeReportRun {
  png: Buffer
  report: MaskCompositeReport
}

async function writeCompositeFixture(alignment: ModelAlignment): Promise<CompositeFixture> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-align-'))
  const source = sourceTexture()
  const sourceFile = path.join(root, 'source.png')
  const mask = await maskPng()

  await fs.writeFile(sourceFile, await rgbaPng(source))

  return {
    root,
    sourceFile,
    modelPng: await rgbaPng(shiftedModel({ source, alignment })),
    maskPng: mask,
  }
}

async function runComposite(
  fixture: CompositeFixture,
  blending: 'natural' | 'simple',
): Promise<CompositeReportRun> {
  let report: MaskCompositeReport | null = null

  const png = await compositeMaskResult({
    sourceFile: fixture.sourceFile,
    result: fixture.modelPng,
    masks: [{ png: fixture.maskPng }],
    featherPx: 0,
    isGuide: false,
    frame: {
      mode: 'full-frame',
      sourceWidth: ALIGN_FIXTURE_WIDTH,
      sourceHeight: ALIGN_FIXTURE_HEIGHT,
      frameWidth: ALIGN_FIXTURE_WIDTH,
      frameHeight: ALIGN_FIXTURE_HEIGHT,
      padX: 0,
      padY: 0,
      box: null,
    },
    blending,
    onMaskReport: (snapshot) => {
      report = snapshot
    },
  })

  if (report === null) {
    throw new Error('mask composite report was not emitted')
  }

  return { png, report }
}

async function expectedSimplePng(fixture: CompositeFixture): Promise<Buffer> {
  const width = ALIGN_FIXTURE_WIDTH
  const height = ALIGN_FIXTURE_HEIGHT
  const source = await readRgba(fixture.sourceFile)
  const area = await readMaskRaw({ png: fixture.maskPng, width, height })
  const bounds = maskBounds({ mask: area, width, height })
  const box = bounds === null ? null : pixelBox({ rect: bounds, width, height })

  const layer = await readModelLayer({
    result: fixture.modelPng,
    box,
    size: { width, height },
    frame: {
      mode: 'full-frame',
      sourceWidth: width,
      sourceHeight: height,
      frameWidth: width,
      frameHeight: height,
      padX: 0,
      padY: 0,
      box: null,
    },
  })

  const edgeFeatherPx = Math.max(0, finalFeatherPx(width, height))

  const alpha = await readMaskAlpha({
    png: fixture.maskPng,
    width,
    height,
    featherPx: edgeFeatherPx,
  })

  const base = blendPyramid({ source, model: layer.pixels, alpha })

  return sharp(base, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()
}

describe('alignment in the mask composite pipeline', () => {
  it('keeps Simple mode byte-equal to the unaligned v0.6.0 pipeline', async () => {
    const fixture = await writeCompositeFixture({ shiftX: 2.5, shiftY: -1.5, scale: 1.012 })

    try {
      const simple = await runComposite(fixture, 'simple')
      const expected = await expectedSimplePng(fixture)

      expect(simple.png.equals(expected)).toBe(true)
      expect(simple.report.align).toBeUndefined()
      expect(maskCompositeDetailLine(simple.report)).not.toContain('Align:')
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })

  it('reports the estimated alignment in the natural result detail', async () => {
    const fixture = await writeCompositeFixture({ shiftX: 2.5, shiftY: -1.5, scale: 1.012 })

    try {
      const natural = await runComposite(fixture, 'natural')
      const alignment = natural.report.align

      expect(alignment).toBeDefined()

      if (alignment === undefined) {
        return
      }

      expect(Math.abs(alignment.shiftX - 2.5)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(alignment.shiftY + 1.5)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(alignment.scale - 1.012)).toBeLessThanOrEqual(0.008)
      expect(maskCompositeDetailLine(natural.report)).toContain('Align: ')
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})
