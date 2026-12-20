import fs from 'node:fs/promises'

import { describe, expect, it } from 'vitest'

import { maskCompositeDetailLine, maskCompositeDetailTokens } from '@/core/mask/composite-report'
import {
  alphaSupportBox,
  combineMattingBand,
  hasFeatherBand,
} from '@/server/tools/mask/matting-edge'
import { runMaskMattingEdge } from '@/server/tools/mask/matting-edge-provider'
import { readRgba } from '@/server/tools/mask/pixels'

import {
  compositeEdge,
  edgeBandSum,
  failingEdge,
  FEATHER_PX,
  MASK,
  maxAdjacent,
  OBJECT,
  objectAlpha,
  pixelAt,
  SCAN_Y,
  writeEdgeFixture,
} from './helpers/mask-matting-edge-fixture'

describe('band-limited matting edge', () => {
  it('keeps the core and outside untouched while following matting in the band', () => {
    const geometric = Uint8Array.from([0, 0, 64, 128, 192, 255, 255, 0, 0, 0])
    const matting = [1, 1, 0, 0, 1, 0, 1, 1, 1, 1]
    const out = combineMattingBand({ geometric, matting, width: 10, height: 1 })

    // Matting scales the smoothstep band so its fade is preserved.
    expect([...out]).toEqual([0, 0, 0, 0, 192, 255, 255, 0, 0, 0])
  })

  it('clamps matting alpha and keeps the geometric value on non-finite samples', () => {
    const geometric = Uint8Array.from([128, 128, 128])
    const matting = [Number.NaN, 2, -1]
    const out = combineMattingBand({ geometric, matting, width: 3, height: 1 })

    expect([...out]).toEqual([128, 128, 0])
  })

  it('returns the geometric alpha unchanged for empty or mismatched matting', () => {
    const geometric = Uint8Array.from([0, 64, 128, 255])
    const empty = combineMattingBand({ geometric, matting: [], width: 2, height: 2 })
    const short = combineMattingBand({ geometric, matting: [1, 1], width: 2, height: 2 })

    expect([...empty]).toEqual([0, 64, 128, 255])
    expect([...short]).toEqual([0, 64, 128, 255])
  })

  it('finds the alpha support box and the feather band', () => {
    const alpha = new Uint8Array(25)

    alpha[6] = 255
    alpha[7] = 128
    alpha[11] = 255

    expect(alphaSupportBox({ alpha, width: 5, height: 5 })).toEqual({
      left: 1,
      top: 1,
      width: 2,
      height: 2,
    })

    expect(hasFeatherBand({ alpha, width: 5, height: 5 })).toBe(true)
    expect(hasFeatherBand({ alpha: new Uint8Array(25), width: 5, height: 5 })).toBe(false)
  })
})

interface ReportExpectation {
  edge: 'matting' | 'feather'
  edgeFallback?: string
  edgeModel?: string
  seam: 'clear' | 'skipped'
}

function expectSkippedGrainReport(report: unknown, expected: ReportExpectation): void {
  expect(report).toMatchObject({
    ...expected,
    blend: 'poisson',
    grain: { isMatched: false, skipReason: 'clean-source', grainSigma: 0 },
  })
}

describe('matting edge composite', () => {
  it('follows the object edge in the feather band and lowers the edge difference', async () => {
    const fixture = await writeEdgeFixture()
    const base = await readRgba(fixture.sourceFile)
    const geometric = await compositeEdge({ fixture, mattingEdge: failingEdge })
    const matted = await compositeEdge({ fixture, mattingEdge: objectAlpha })

    expectSkippedGrainReport(geometric.report, {
      edge: 'feather',
      edgeFallback: 'matting worker failed',
      seam: 'skipped',
    })

    expectSkippedGrainReport(matted.report, {
      edge: 'matting',
      edgeModel: 'birefnet-lite',
      seam: 'clear',
    })

    const before = edgeBandSum({ base, composite: geometric.composite })
    const after = edgeBandSum({ base, composite: matted.composite })

    expect(before.count).toBe(288)
    expect(before.sum / before.count).toBeGreaterThan(1)
    // Matting alpha zero over background clears the band outside the object.
    expect(after.sum).toBe(0)

    const objectPixel = pixelAt({ ...base, x: OBJECT.x + OBJECT.width - 2, y: SCAN_Y })
    const mattedOffset = (SCAN_Y * 96 + OBJECT.x + OBJECT.width - 2) * 4

    expect(matted.composite.subarray(mattedOffset, mattedOffset + 3)).not.toEqual(
      Buffer.from(objectPixel),
    )

    const seamBefore = maxAdjacent({ data: geometric.composite, y: SCAN_Y, fromX: 60, toX: 64 })
    const seamAfter = maxAdjacent({ data: matted.composite, y: SCAN_Y, fromX: 60, toX: 64 })

    // The smooth geometric band measured 3 levels across x 60..64 and the
    // matting multiplier lowers it to 1 level; raw model steps 119 levels.
    expect(seamBefore).toBeGreaterThan(0)
    expect(seamAfter).toBeLessThan(seamBefore)
    expect(seamAfter).toBeLessThanOrEqual(2)

    await fs.rm(fixture.root, { recursive: true, force: true })
  })

  it('keeps the geometric feather with the missing model reason, no model installed', async () => {
    const fixture = await writeEdgeFixture()
    const baseline = await compositeEdge({ fixture, mattingEdge: failingEdge })
    const fallback = await compositeEdge({ fixture })

    expectSkippedGrainReport(fallback.report, {
      edge: 'feather',
      edgeFallback: 'no matting model installed',
      seam: 'skipped',
    })

    expect(fallback.composite.equals(baseline.composite)).toBe(true)

    await fs.rm(fixture.root, { recursive: true, force: true })
  })

  it('runs the production provider without a model as a recorded fallback', async () => {
    const fixture = await writeEdgeFixture()

    await expect(
      runMaskMattingEdge({
        pixels: await readRgba(fixture.modelPng),
        box: { left: MASK.x, top: MASK.y, width: MASK.width, height: MASK.height },
        bandPx: FEATHER_PX,
      }),
    ).rejects.toThrow('no matting model installed')

    await fs.rm(fixture.root, { recursive: true, force: true })
  })

  it('falls back to the feather when the matting alpha is empty', async () => {
    const fixture = await writeEdgeFixture()
    const baseline = await compositeEdge({ fixture, mattingEdge: failingEdge })

    const empty = await compositeEdge({
      fixture,
      mattingEdge: async () => {
        return { alpha: new Float32Array(0), modelId: 'birefnet-lite' }
      },
    })

    expectSkippedGrainReport(empty.report, {
      edge: 'feather',
      edgeFallback: 'matting returned an empty alpha',
      seam: 'skipped',
    })

    expect(empty.composite.equals(baseline.composite)).toBe(true)

    await fs.rm(fixture.root, { recursive: true, force: true })
  })
})

describe('matting edge details', () => {
  it('formats exactly the Edge, Blend, Color and Seam detail tokens', () => {
    expect(maskCompositeDetailLine({ edge: 'matting', edgeModel: 'birefnet-lite' })).toBe(
      'Edge: matting · Blend: poisson · Color: matched · Seam: clear',
    )

    expect(maskCompositeDetailTokens({ edge: 'feather' })).toEqual([
      'Edge: feather',
      'Blend: poisson',
      'Color: matched',
      'Seam: clear',
    ])

    expect(
      maskCompositeDetailLine({ edge: 'feather', edgeFallback: 'no matting model installed' }),
    ).toBe(
      'Edge: feather (Matting unavailable: no matting model installed) · Blend: poisson · Color: matched · Seam: clear',
    )

    // Grain and sharpness match fold into the Color token instead of a fifth token.
    expect(
      maskCompositeDetailTokens({
        edge: 'matting',
        blend: 'poisson',
        seam: 'clear',
        grain: {
          isMatched: true,
          sourceNoise: 16,
          sourceSharpness: 8,
          modelNoise: 1,
          modelSharpness: 1,
          grainSigma: 12,
          sharpenAmount: 0.5,
        },
      }),
    ).toEqual(['Edge: matting', 'Blend: poisson', 'Color: matched', 'Seam: clear'])

    expect(maskCompositeDetailLine({ edge: 'feather', blend: 'multi-band' })).toBe(
      'Edge: feather · Blend: multi-band · Color: matched · Seam: clear',
    )
  })
})
