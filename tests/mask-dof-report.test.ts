import { describe, expect, it } from 'vitest'

import {
  maskCompositeDetailLine,
  maskCompositeDetailTokens,
  MaskCompositeReportSchema,
} from '@/core/mask/composite-report'

describe('mask composite Dof report token', () => {
  it('parses the defocus step fields and renders the widened band range', () => {
    const parsed = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'structure',
      dof: {
        blurPx: 2,
        blurTiles: 120,
        bandBasePx: 16,
        bandMaxPx: 30,
        depth: 'guarded',
      },
    })

    expect(parsed.dof).toEqual({
      blurPx: 2,
      blurTiles: 120,
      bandBasePx: 16,
      bandMaxPx: 30,
      depth: 'guarded',
    })

    expect(maskCompositeDetailTokens(parsed)).toEqual([
      'Edge: feather',
      'Blend: border mix',
      'Color: matched',
      'Seam: structure',
      'Dof: band 16-30px, blur 2px, depth guarded',
    ])
  })

  it('renders a single band width, zero blur and skipped depth when unchanged', () => {
    const parsed = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'structure',
      dof: {
        blurPx: 0,
        blurTiles: 0,
        bandBasePx: 16,
        bandMaxPx: 16,
        depth: 'skipped',
      },
    })

    expect(maskCompositeDetailLine(parsed)).toBe(
      'Edge: feather · Blend: border mix · Color: matched · Seam: structure · Dof: band 16px, blur 0px, depth skipped',
    )
  })

  it('keeps legacy reports parseable without a Dof token', () => {
    const legacy = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'structure',
    })

    expect(legacy.dof).toBeUndefined()

    expect(maskCompositeDetailLine(legacy)).toBe(
      'Edge: feather · Blend: border mix · Color: matched · Seam: structure',
    )
  })
})
