import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import {
  maskCompositeDetailLine,
  type MaskCompositeReport,
  MaskCompositeReportSchema,
} from '@/core/mask/composite-report'
import { alphaSupportBox } from '@/server/tools/mask/border-distance'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import { finalFeatherPx } from '@/server/tools/mask/final-feather'
import { readMaskAlpha, readMaskRaw } from '@/server/tools/mask/pixels'
import type { FinalMaskDebug } from '@/server/tools/mask/post-process'
import { safeMarginPx } from '@/server/tools/mask/safe-margin'

import { maskInwardDistances } from './helpers/mask-inward-distance'
import { loadMaskV060Fixtures, type MaskV060Fixture } from './helpers/mask-v060-fixture'

interface CompositeRun {
  png: Buffer
  report: MaskCompositeReport
  debug: FinalMaskDebug | null
}

interface RawRgba {
  data: Buffer
  width: number
  height: number
}

interface MaskGeometry {
  alpha: Uint8Array
  shortSide: number
  marginPx: number
}

interface PixelCompareParams {
  natural: Buffer
  golden: Buffer
  offset: number
}

interface BandChangeParams {
  fixture: MaskV060Fixture
  alpha: Uint8Array
  distances: Float64Array
  bandPx: number
  natural: Buffer
  golden: Buffer
}

function expectedBandPx(shortSide: number, marginPx: number): number {
  if (
    !Number.isFinite(shortSide) ||
    !Number.isFinite(marginPx) ||
    shortSide <= 0 ||
    marginPx <= 0
  ) {
    return 0
  }

  return Math.max(
    1,
    Math.min(Math.round(marginPx), Math.min(shortSide, Math.max(16, Math.round(shortSide * 0.03)))),
  )
}

async function rawRgba(png: Buffer): Promise<RawRgba> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

  return { data, width: info.width, height: info.height }
}

async function runComposite(
  fixture: MaskV060Fixture,
  blending: 'natural' | 'simple',
): Promise<CompositeRun> {
  let report: MaskCompositeReport | null = null
  let debug: FinalMaskDebug | null = null

  const png = await compositeMaskResult({
    sourceFile: fixture.sourceFile,
    result: fixture.result,
    masks: fixture.masks,
    featherPx: fixture.featherPx,
    isGuide: fixture.isGuide,
    frame: fixture.frame,
    blending,
    onMaskDebug: (snapshot) => {
      debug = snapshot
    },
    onMaskReport: (snapshot) => {
      report = snapshot
    },
  })

  if (report === null) {
    throw new Error(`mask composite report was not emitted for ${fixture.name}`)
  }

  return { png, report: MaskCompositeReportSchema.parse(report), debug }
}

async function maskGeometry(fixture: MaskV060Fixture): Promise<MaskGeometry> {
  const png = fixture.masks[0]?.png

  if (png === undefined) {
    throw new Error(`missing mask for ${fixture.name}`)
  }

  const area = await readMaskRaw({ png, width: fixture.width, height: fixture.height })

  if (fixture.isGuide) {
    const run = await runComposite(fixture, 'simple')

    if (run.debug === null) {
      throw new Error(`missing guide debug for ${fixture.name}`)
    }

    const box = alphaSupportBox({
      alpha: run.debug.region,
      width: fixture.width,
      height: fixture.height,
    })

    const shortSide = box === null ? 0 : Math.min(box.width, box.height)

    return { alpha: run.debug.alpha, shortSide, marginPx: run.debug.marginPx }
  }

  const featherPx = Math.max(fixture.featherPx, finalFeatherPx(fixture.width, fixture.height))

  const alpha = await readMaskAlpha({
    png,
    width: fixture.width,
    height: fixture.height,
    featherPx,
  })

  const box = alphaSupportBox({ alpha, width: fixture.width, height: fixture.height })
  const shortSide = box === null ? 0 : Math.min(box.width, box.height)

  return {
    alpha,
    shortSide,
    marginPx: safeMarginPx({ area, width: fixture.width, height: fixture.height }),
  }
}

function isPixelEqual(params: PixelCompareParams): boolean {
  const { natural, golden, offset } = params

  for (let channel = 0; channel < 4; channel += 1) {
    if ((natural[offset + channel] ?? 0) !== (golden[offset + channel] ?? 0)) {
      return false
    }
  }

  return true
}

function assertBandChanges(params: BandChangeParams): number {
  const { fixture, alpha, distances, bandPx, natural, golden } = params
  const pixelCount = fixture.width * fixture.height
  let changed = 0

  for (let index = 0; index < pixelCount; index += 1) {
    const offset = index * 4
    const pixelAlpha = alpha[index] ?? 0
    const distance = distances[index] ?? 0
    const isSame = isPixelEqual({ natural, golden, offset })

    if (!isSame) {
      changed += 1
      expect(pixelAlpha, `${fixture.name} changed outside alpha support`).toBeGreaterThan(0)
      expect(distance, `${fixture.name} changed outside band`).toBeLessThan(bandPx)
    }

    if (pixelAlpha === 0 || distance >= bandPx) {
      expect(isSame, `${fixture.name} pixel ${String(index)} outside band`).toBe(true)
    }

    expect(natural[offset + 3], `${fixture.name} alpha ${String(index)}`).toBe(golden[offset + 3])
  }

  return changed
}

async function assertSimpleFixture(fixture: MaskV060Fixture): Promise<void> {
  const run = await runComposite(fixture, 'simple')

  expect(run.png.equals(fixture.expected), `${fixture.name} simple bytes`).toBe(true)

  const color = fixture.isGuide ? 'matched' : 'none'

  expect(run.report).toMatchObject({
    blending: 'simple',
    edge: 'feather',
    blend: 'feather',
    color,
    seam: 'skipped',
    seamReason: 'simple mode',
  })

  expect(run.report.tone).toBeUndefined()

  const colorToken = fixture.isGuide ? 'matched' : 'not matched'

  expect(maskCompositeDetailLine(run.report)).toBe(
    `Edge: feather · Blend: feather · Color: ${colorToken} · Seam: skipped (simple mode)`,
  )
}

async function assertNaturalFixture(fixture: MaskV060Fixture): Promise<void> {
  const geometry = await maskGeometry(fixture)
  const bandPx = expectedBandPx(geometry.shortSide, geometry.marginPx)

  expect(bandPx, `${fixture.name} band`).toBeGreaterThan(1)

  const run = await runComposite(fixture, 'natural')
  const natural = await rawRgba(run.png)
  const golden = await rawRgba(fixture.expected)

  const distances = maskInwardDistances({
    alpha: geometry.alpha,
    width: fixture.width,
    height: fixture.height,
  })

  expect(natural.width).toBe(golden.width)
  expect(natural.height).toBe(golden.height)

  const changed = assertBandChanges({
    fixture,
    alpha: geometry.alpha,
    distances,
    bandPx,
    natural: natural.data,
    golden: golden.data,
  })

  expect(changed, `${fixture.name} natural changes`).toBeGreaterThan(0)

  const color = fixture.isGuide ? 'matched' : 'none'

  expect(run.report).toMatchObject({
    blending: 'natural',
    edge: 'feather',
    blend: 'border',
    color,
    seam: 'structure',
    align: { shiftX: 0, shiftY: 0, scale: 1 },
    tone: 'matched',
  })

  expect(run.report.seamReason).toBeUndefined()

  const colorToken = fixture.isGuide ? 'matched' : 'not matched'

  const lightSuffix = fixture.isGuide
    ? ' · Light: (?:spread|unchanged)'
    : '(?: · Light: (?:spread|unchanged))?'

  expect(maskCompositeDetailLine(run.report)).toMatch(
    new RegExp(
      `^Edge: feather · Blend: border mix · Align: 0\\.00px, 0\\.00px, scale 1\\.000 · Color: ${colorToken} · Seam: structure · Dof: band \\d+(?:-\\d+)?px, blur \\d+px, depth (?:guarded|skipped|unavailable) · Tone: matched${lightSuffix}$`,
    ),
  )
}

describe('v0.6.0 mask composite golden', () => {
  it('matches the v0.6.0 golden bytes in Simple mode for guide and plane', async () => {
    const fixtures = await loadMaskV060Fixtures()

    const names = fixtures.map((fixture) => {
      return fixture.name
    })

    expect(names.sort()).toEqual(['guide', 'plane'])

    for (const fixture of fixtures) {
      await assertSimpleFixture(fixture)
    }
  })

  it('changes only the inward border band in Natural mode and reports the border tokens', async () => {
    const fixtures = await loadMaskV060Fixtures()

    for (const fixture of fixtures) {
      await assertNaturalFixture(fixture)
    }
  }, 60_000)
})
