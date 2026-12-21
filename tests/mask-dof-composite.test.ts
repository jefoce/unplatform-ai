import fs from 'node:fs/promises'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  maskCompositeDetailLine,
  type MaskCompositeReport,
  MaskCompositeReportSchema,
} from '@/core/mask/composite-report'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import type { MaskDepthMap } from '@/server/tools/mask/depth-guard'

import {
  DOF_HEIGHT,
  DOF_WIDTH,
  type DofFixtureFiles,
  writeDofFixture,
} from './helpers/mask-dof-fixture'

let fixture: DofFixtureFiles

interface CompositeRunParams {
  blending: 'simple' | 'natural'
  depth?: MaskDepthMap | null
}

interface CompositeRun {
  png: Buffer
  report: MaskCompositeReport
}

async function runComposite(params: CompositeRunParams): Promise<CompositeRun> {
  let report: MaskCompositeReport | null = null

  const png = await compositeMaskResult({
    sourceFile: fixture.sourceFile,
    result: fixture.resultPng,
    masks: [{ png: fixture.maskPng }],
    featherPx: 0,
    isGuide: false,
    frame: {
      mode: 'full-frame',
      sourceWidth: DOF_WIDTH,
      sourceHeight: DOF_HEIGHT,
      frameWidth: DOF_WIDTH,
      frameHeight: DOF_HEIGHT,
      padX: 0,
      padY: 0,
      box: null,
    },
    blending: params.blending,
    depth: params.depth,
    onMaskReport: (snapshot) => {
      report = snapshot
    },
  })

  if (report === null) {
    throw new Error('mask composite emitted no report')
  }

  return { png, report }
}

beforeAll(async () => {
  fixture = await writeDofFixture()
})

afterAll(async () => {
  await fs.rm(fixture.root, { recursive: true, force: true })
})

describe('mask defocus Natural composite', () => {
  it('keeps Simple byte-equal with or without a depth map and reports no Dof step', async () => {
    const simple = await runComposite({ blending: 'simple' })
    const withDepth = await runComposite({ blending: 'simple', depth: fixture.pixels.depth })
    const parsed = MaskCompositeReportSchema.parse(simple.report)

    expect(parsed.dof).toBeUndefined()
    expect(withDepth.png.equals(simple.png)).toBe(true)
    expect(maskCompositeDetailLine(parsed)).not.toContain('Dof:')
    expect(maskCompositeDetailLine(parsed)).not.toContain('Tone:')
  })

  it('reports blur match, adaptive band and guarded depth in Natural mode', async () => {
    const natural = await runComposite({ blending: 'natural', depth: fixture.pixels.depth })
    const repeat = await runComposite({ blending: 'natural', depth: fixture.pixels.depth })
    const simple = await runComposite({ blending: 'simple' })
    const parsed = MaskCompositeReportSchema.parse(natural.report)

    expect(natural.png.equals(simple.png)).toBe(false)
    expect(repeat.png.equals(natural.png)).toBe(true)

    expect(parsed.dof).toEqual({
      blurPx: 2,
      blurTiles: expect.any(Number),
      bandBasePx: 16,
      bandMaxPx: 22,
      depth: 'guarded',
    })

    expect(parsed.dof?.blurTiles ?? 0).toBeGreaterThan(0)
    expect(maskCompositeDetailLine(parsed)).toContain('Dof: band 16-22px, blur 2px, depth guarded')
    expect(maskCompositeDetailLine(parsed)).toContain('Tone: matched')
  })

  it('skips depth cleanly when the Depth model is not installed', async () => {
    const natural = await runComposite({ blending: 'natural' })
    const parsed = MaskCompositeReportSchema.parse(natural.report)

    expect(parsed.dof?.depth).toBe('unavailable')
    expect(parsed.dof?.blurPx).toBe(2)
    expect(parsed.dof?.bandMaxPx).toBeGreaterThan(parsed.dof?.bandBasePx ?? 0)
    expect(maskCompositeDetailLine(parsed)).toContain('depth unavailable')
  })
})
