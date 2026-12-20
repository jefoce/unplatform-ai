import fs from 'node:fs/promises'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { ImageSubmitSchema } from '@/core/api/image'
import { MaskDocSchema } from '@/core/mask/areas'
import {
  MASK_BLENDING_DEFAULT,
  MASK_BLENDING_LABELS,
  MASK_BLENDING_MODES,
  maskBlendingOf,
} from '@/core/mask/blending'
import { maskCompositeDetailLine, MaskCompositeReportSchema } from '@/core/mask/composite-report'
import { SEEDREAM_5_FLASH } from '@/core/presets/image/seedream/seedream-5-0-flash'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import { finalFeatherPx } from '@/server/tools/mask/final-feather'
import { readMaskAlpha, readRgba } from '@/server/tools/mask/pixels'
import { blendPyramid } from '@/server/tools/mask/pyramid-blend'

import { FEATHER_PX, objectAlpha, writeEdgeFixture } from './helpers/mask-matting-edge-fixture'

const SIZE = 96

const SUBMIT_BASE = {
  presetId: SEEDREAM_5_FLASH.id,
  prompt: 'a cat',
  count: 1,
  aspectRatio: '1:1',
  resolution: '1K',
  quality: null,
  background: null,
  references: [],
  seed: null,
}

const LEGACY_DOC = {
  schemaVersion: 2,
  primaryImageId: 'upload-one',
  primaryVersionId: null,
  areas: [],
}

async function rawPixels(png: Buffer): Promise<Buffer> {
  return Buffer.from(await sharp(png).ensureAlpha().raw().toBuffer())
}

describe('mask blending schema', () => {
  it('defaults legacy docs and requests to natural', () => {
    expect(MASK_BLENDING_MODES).toEqual(['natural', 'simple'])
    expect(MASK_BLENDING_DEFAULT).toBe('natural')
    expect(MASK_BLENDING_LABELS).toEqual({ natural: 'Natural', simple: 'Simple' })
    expect(maskBlendingOf(undefined)).toBe('natural')

    const doc = MaskDocSchema.parse(LEGACY_DOC)

    expect(doc.blending).toBeUndefined()
    expect(maskBlendingOf(doc.blending)).toBe('natural')

    const legacyBody = ImageSubmitSchema.parse({
      ...SUBMIT_BASE,
      maskMode: { transport: 'guide', regions: [], feather: 3 },
    })

    expect(legacyBody.maskMode?.blending).toBeUndefined()
    expect(maskBlendingOf(legacyBody.maskMode?.blending)).toBe('natural')
  })

  it('accepts simple and rejects an unknown blending', () => {
    const doc = MaskDocSchema.parse({ ...LEGACY_DOC, blending: 'simple' })

    expect(doc.blending).toBe('simple')

    const body = ImageSubmitSchema.parse({
      ...SUBMIT_BASE,
      maskMode: { transport: 'guide', regions: [], feather: 3, blending: 'simple' },
    })

    expect(body.maskMode?.blending).toBe('simple')

    expect(
      ImageSubmitSchema.safeParse({
        ...SUBMIT_BASE,
        maskMode: { transport: 'guide', regions: [], feather: 3, blending: 'glow' },
      }).success,
    ).toBe(false)

    expect(MaskDocSchema.safeParse({ ...LEGACY_DOC, blending: 'glow' }).success).toBe(false)
  })
})

describe('mask blending simple', () => {
  it('reproduces legacy feather pixels for simple and reports the simple tokens', async () => {
    const fixture = await writeEdgeFixture()

    try {
      let mattingCalls = 0
      let seamCalls = 0
      let report: ReturnType<typeof MaskCompositeReportSchema.parse> | null = null

      const png = await compositeMaskResult({
        sourceFile: fixture.sourceFile,
        result: fixture.modelPng,
        masks: [{ png: fixture.maskPng }],
        featherPx: FEATHER_PX,
        isGuide: false,
        blending: 'simple',
        mattingEdge: async (params) => {
          mattingCalls += 1

          return objectAlpha(params)
        },
        seamExecutor: {
          run: () => {
            seamCalls += 1

            return Promise.reject(new Error('simple must not repair seams'))
          },
        },
        onMaskReport: (snapshot) => {
          report = snapshot
        },
      })

      const source = await readRgba(fixture.sourceFile)
      const model = await readRgba(fixture.modelPng)
      const featherPx = Math.max(FEATHER_PX, finalFeatherPx(SIZE, SIZE))

      const geometric = await readMaskAlpha({
        png: fixture.maskPng,
        width: SIZE,
        height: SIZE,
        featherPx,
      })

      const legacyRaw = blendPyramid({ source, model, alpha: geometric })

      const legacyPng = await sharp(legacyRaw, {
        raw: { width: SIZE, height: SIZE, channels: 4 },
      })
        .png()
        .toBuffer()

      expect((await rawPixels(png)).equals(await rawPixels(legacyPng))).toBe(true)
      expect(mattingCalls).toBe(0)
      expect(seamCalls).toBe(0)

      const parsed = MaskCompositeReportSchema.parse(report)

      expect(parsed).toMatchObject({
        blending: 'simple',
        edge: 'feather',
        blend: 'feather',
        color: 'none',
        seam: 'skipped',
      })

      expect(parsed.grain).toBeUndefined()

      expect(maskCompositeDetailLine(parsed)).toBe(
        'Edge: feather · Blend: feather · Color: not matched · Seam: skipped (simple mode)',
      )
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})

describe('mask blending natural', () => {
  it('runs every natural step by default and reports the natural tokens', async () => {
    const fixture = await writeEdgeFixture()

    try {
      let report: ReturnType<typeof MaskCompositeReportSchema.parse> | null = null
      let seamCalls = 0

      await compositeMaskResult({
        sourceFile: fixture.sourceFile,
        result: fixture.modelPng,
        masks: [{ png: fixture.maskPng }],
        featherPx: FEATHER_PX,
        isGuide: false,
        mattingEdge: objectAlpha,
        seamExecutor: {
          run: (input) => {
            seamCalls += 1

            return Promise.resolve({
              data: new Uint8ClampedArray(input.image.data),
              width: input.image.width,
              height: input.image.height,
              channels: input.image.channels,
            })
          },
        },
        onMaskReport: (snapshot) => {
          report = snapshot
        },
      })

      const parsed = MaskCompositeReportSchema.parse(report)

      // The smooth matting band clears the edge below the stricter seam check.
      expect(parsed).toMatchObject({
        blending: 'natural',
        edge: 'matting',
        edgeModel: 'birefnet-lite',
        blend: 'poisson',
        color: 'matched',
        seam: 'clear',
      })

      expect(seamCalls).toBe(0)
      expect(parsed.grain).toBeDefined()

      expect(maskCompositeDetailLine(parsed)).toBe(
        'Edge: matting · Blend: poisson · Color: matched · Seam: clear',
      )
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})
