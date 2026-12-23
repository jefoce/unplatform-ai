import { describe, expect, it } from 'vitest'

import {
  maskCompositeDetailLine,
  maskCompositeDetailTokens,
  MaskCompositeReportSchema,
} from '@/core/mask/composite-report'

const DOF = {
  blurPx: 2,
  blurTiles: 120,
  bandBasePx: 16,
  bandMaxPx: 30,
  depth: 'guarded',
} as const

describe('mask composite tone report token', () => {
  it('renders the tone step after the defocus step', () => {
    const parsed = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'structure',
      dof: DOF,
      tone: 'matched',
    })

    expect(parsed.tone).toBe('matched')

    expect(maskCompositeDetailTokens(parsed)).toEqual([
      'Edge: feather',
      'Blend: border mix',
      'Color: matched',
      'Seam: structure',
      'Dof: band 16-30px, blur 2px, depth guarded',
      'Tone: matched',
    ])

    expect(maskCompositeDetailLine(parsed)).toBe(
      'Edge: feather · Blend: border mix · Color: matched · Seam: structure · Dof: band 16-30px, blur 2px, depth guarded · Tone: matched',
    )
  })

  it('renders an unmatched tone step as not matched', () => {
    const parsed = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'none',
      seam: 'structure',
      tone: 'none',
    })

    expect(maskCompositeDetailLine(parsed)).toBe(
      'Edge: feather · Blend: border mix · Color: not matched · Seam: structure · Tone: not matched',
    )
  })

  it('keeps reports without a tone step parseable', () => {
    const legacy = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'structure',
      dof: DOF,
    })

    expect(legacy.tone).toBeUndefined()

    expect(maskCompositeDetailLine(legacy)).toBe(
      'Edge: feather · Blend: border mix · Color: matched · Seam: structure · Dof: band 16-30px, blur 2px, depth guarded',
    )
  })
})
