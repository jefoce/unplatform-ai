import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import {
  maskCompositeDetailLine,
  MaskCompositeReportSchema,
  type MaskCompositeReport,
} from '@/core/mask/composite-report'
import { maskBounds } from '@/core/tools/mask/masks'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import { finalFeatherPx } from '@/server/tools/mask/final-feather'
import { pixelBox } from '@/server/tools/mask/model-layer'
import { readMaskAlpha, readMaskRaw } from '@/server/tools/mask/pixels'
import type { FinalMaskDebug } from '@/server/tools/mask/post-process'
import { safeMarginPx } from '@/server/tools/mask/safe-margin'

import { loadMaskV060Fixtures, type MaskV060Fixture } from './helpers/mask-v060-fixture'

interface CompositeRun {
  png: Buffer
  report: MaskCompositeReport
  debug: FinalMaskDebug | null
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

function inwardDistances(alpha: Uint8Array, width: number, height: number): Float64Array {
  const zeros: number[] = []

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((alpha[y * width + x] ?? 0) === 0) {
        zeros.push(x, y)
      }
    }
  }

  const out = new Float64Array(width * height)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x

      if ((alpha[index] ?? 0) === 0) {
        out[index] = 0

        continue
      }

      const left = x + 1
      const right = width - x
      const top = y + 1
      const bottom = height - y
      let best = Math.min(left * left, right * right, top * top, bottom * bottom)

      for (let zero = 0; zero < zeros.length; zero += 2) {
        const dx = x - (zeros[zero] ?? 0)
        const dy = y - (zeros[zero + 1] ?? 0)
        const distance = dx * dx + dy * dy

        if (distance < best) {
          best = distance
        }
      }

      out[index] = Math.sqrt(best)
    }
  }

  return out
}

async function rawRgba(png: Buffer): Promise<{ data: Buffer; width: number; height: number }> {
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

async function maskGeometry(
  fixture: MaskV060Fixture,
): Promise<{ alpha: Uint8Array; shortSide: number; marginPx: number }> {
  const png = fixture.masks[0]?.png

  if (png === undefined) {
    throw new Error(`missing mask for ${fixture.name}`)
  }

  const area = await readMaskRaw({ png, width: fixture.width, height: fixture.height })
  const bounds = maskBounds({ mask: area, width: fixture.width, height: fixture.height })
  const box =
    bounds === null
      ? null
      : pixelBox({ rect: bounds, width: fixture.width, height: fixture.height })
  const shortSide = box === null ? 0 : Math.min(box.width, box.height)

  if (fixture.isGuide) {
    const run = await runComposite(fixture, 'simple')

    if (run.debug === null) {
      throw new Error(`missing guide debug for ${fixture.name}`)
    }

    return { alpha: run.debug.alpha, shortSide, marginPx: run.debug.marginPx }
  }

  const featherPx = Math.max(fixture.featherPx, finalFeatherPx(fixture.width, fixture.height))
  const alpha = await readMaskAlpha({
    png,
    width: fixture.width,
    height: fixture.height,
    featherPx,
  })

  return {
    alpha,
    shortSide,
    marginPx: safeMarginPx({ area, width: fixture.width, height: fixture.height }),
  }
}

describe('v0.6.0 mask composite golden', () => {
  it('matches the v0.6.0 golden bytes in Simple mode for guide and plane', async () => {
    const fixtures = await loadMaskV060Fixtures()

    expect(fixtures.map((fixture) => fixture.name).sort()).toEqual(['guide', 'plane'])

    for (const fixture of fixtures) {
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

      const expectedLine = fixture.isGuide
        ? 'Edge: feather · Blend: feather · Color: matched · Seam: skipped (simple mode)'
        : 'Edge: feather · Blend: feather · Color: not matched · Seam: skipped (simple mode)'

      expect(maskCompositeDetailLine(run.report)).toBe(expectedLine)
    }
  })

  it('changes only the inward border band in Natural mode and reports the border tokens', async () => {
    const fixtures = await loadMaskV060Fixtures()

    for (const fixture of fixtures) {
      const geometry = await maskGeometry(fixture)
      const bandPx = expectedBandPx(geometry.shortSide, geometry.marginPx)

      expect(bandPx, `${fixture.name} band`).toBeGreaterThan(1)

      const run = await runComposite(fixture, 'natural')
      const natural = await rawRgba(run.png)
      const golden = await rawRgba(fixture.expected)
      const distances = inwardDistances(geometry.alpha, fixture.width, fixture.height)

      expect(natural.width).toBe(golden.width)
      expect(natural.height).toBe(golden.height)

      let changed = 0

      for (let index = 0; index < fixture.width * fixture.height; index += 1) {
        const offset = index * 4
        const alpha = geometry.alpha[index] ?? 0
        const distance = distances[index] ?? 0
        const same =
          (natural.data[offset] ?? 0) === (golden.data[offset] ?? 0) &&
          (natural.data[offset + 1] ?? 0) === (golden.data[offset + 1] ?? 0) &&
          (natural.data[offset + 2] ?? 0) === (golden.data[offset + 2] ?? 0) &&
          (natural.data[offset + 3] ?? 0) === (golden.data[offset + 3] ?? 0)

        if (!same) {
          changed += 1
          expect(alpha, `${fixture.name} changed outside alpha support`).toBeGreaterThan(0)
          expect(distance, `${fixture.name} changed outside band`).toBeLessThan(bandPx)
        }

        if (alpha === 0 || distance >= bandPx) {
          expect(same, `${fixture.name} pixel ${String(index)} outside band`).toBe(true)
        }

        expect(natural.data[offset + 3], `${fixture.name} alpha ${String(index)}`).toBe(
          golden.data[offset + 3],
        )
      }

      expect(changed, `${fixture.name} natural changes`).toBeGreaterThan(0)

      const color = fixture.isGuide ? 'matched' : 'none'

      expect(run.report).toMatchObject({
        blending: 'natural',
        edge: 'feather',
        blend: 'border',
        color,
        seam: 'skipped',
      })
      expect(run.report.seamReason).toBeUndefined()

      const colorToken = fixture.isGuide ? 'matched' : 'not matched'

      expect(maskCompositeDetailLine(run.report)).toBe(
        `Edge: feather · Blend: border mix · Color: ${colorToken} · Seam: skipped`,
      )
    }
  }, 60_000)
})
