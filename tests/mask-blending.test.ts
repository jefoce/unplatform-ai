import { describe, expect, it } from 'vitest'

import { ImageSubmitSchema } from '@/core/api/image'
import { MaskDocSchema } from '@/core/mask/areas'
import {
  MASK_BLENDING_DEFAULT,
  MASK_BLENDING_LABELS,
  MASK_BLENDING_MODES,
  maskBlendingOf,
} from '@/core/mask/blending'
import {
  maskCompositeDetailLine,
  type MaskCompositeReport,
  MaskCompositeReportSchema,
} from '@/core/mask/composite-report'
import { SEEDREAM_5_FLASH } from '@/core/presets/image/seedream/seedream-5-0-flash'
import { compositeMaskResult } from '@/server/tools/mask/composite'

import { loadMaskV060Fixtures } from './helpers/mask-v060-fixture'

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

async function runComposite(
  name: string,
  blending: 'natural' | 'simple',
): Promise<{ png: Buffer; report: MaskCompositeReport }> {
  const fixtures = await loadMaskV060Fixtures()

  const fixture = fixtures.find((entry) => {
    return entry.name === name
  })

  if (fixture === undefined) {
    throw new Error(`missing fixture ${name}`)
  }

  let report: MaskCompositeReport | null = null

  const png = await compositeMaskResult({
    sourceFile: fixture.sourceFile,
    result: fixture.result,
    masks: fixture.masks,
    featherPx: fixture.featherPx,
    isGuide: fixture.isGuide,
    frame: fixture.frame,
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

describe('mask blending simple', () => {
  it('reproduces the v0.6.0 golden pixels and reports the simple tokens', async () => {
    const fixture = (await loadMaskV060Fixtures()).find((entry) => {
      return entry.name === 'plane'
    })

    if (fixture === undefined) {
      throw new Error('missing plane fixture')
    }

    const simple = await runComposite('plane', 'simple')
    const parsed = MaskCompositeReportSchema.parse(simple.report)

    expect(simple.png.equals(fixture.expected)).toBe(true)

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
  })
})

describe('mask blending natural', () => {
  it('adds only the border mix and reports the natural tokens', async () => {
    const simple = await runComposite('guide', 'simple')
    const natural = await runComposite('guide', 'natural')
    const parsed = MaskCompositeReportSchema.parse(natural.report)

    expect(simple.png.equals(natural.png)).toBe(false)

    expect(parsed).toMatchObject({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'structure',
      align: { shiftX: 0, shiftY: 0, scale: 1 },
      tone: 'matched',
    })

    expect(parsed.grain).toBeUndefined()

    expect(maskCompositeDetailLine(parsed)).toMatch(
      /^Edge: feather · Blend: border mix · Align: 0\.00px, 0\.00px, scale 1\.000 · Color: matched · Seam: structure · Dof: band \d+(?:-\d+)?px, blur \d+px, depth (?:guarded|skipped|unavailable) · Tone: matched · Light: (?:spread|unchanged)$/,
    )
  })
})
