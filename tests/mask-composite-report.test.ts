import { describe, expect, it } from 'vitest'

import {
  maskCompositeDetailLine,
  maskCompositeDetailTokens,
  MaskCompositeReportSchema,
} from '@/core/mask/composite-report'

describe('legacy mask composite report details', () => {
  it('parses and renders legacy matting, poisson and grain reports', () => {
    const report = MaskCompositeReportSchema.parse({
      edge: 'matting',
      edgeModel: 'birefnet-lite',
      blend: 'poisson',
      color: 'matched',
      seam: 'clear',
      grain: {
        isMatched: false,
        skipReason: 'clean-source',
        sourceNoise: 1.2,
        sourceSharpness: 3.4,
        modelNoise: 1.1,
        modelSharpness: 3.2,
        grainSigma: 0,
        sharpenAmount: 0,
      },
    })

    expect(report.grain?.skipReason).toBe('clean-source')
    expect(report.edgeModel).toBe('birefnet-lite')

    expect(maskCompositeDetailLine(report)).toBe(
      'Edge: matting · Blend: poisson · Color: matched · Seam: clear',
    )
  })

  it('keeps legacy difference, multi-band and fallback tokens', () => {
    const difference = MaskCompositeReportSchema.parse({
      edge: 'difference',
      blend: 'multi-band',
      color: 'none',
      seam: 'repaired',
    })

    expect(maskCompositeDetailLine(difference)).toBe(
      'Edge: difference · Blend: multi-band · Color: not matched · Seam: repaired',
    )

    const fallback = MaskCompositeReportSchema.parse({
      edge: 'feather',
      edgeFallback: 'no matting model installed',
      blend: 'poisson',
      color: 'matched',
      seam: 'matched',
    })

    expect(maskCompositeDetailTokens(fallback)).toEqual([
      'Edge: feather (Matting unavailable: no matting model installed)',
      'Blend: poisson',
      'Color: matched',
      'Seam: clear',
    ])
  })

  it('falls back to the legacy poisson blend when an old report has no blend', () => {
    const report = MaskCompositeReportSchema.parse({
      edge: 'feather',
      color: 'matched',
    })

    expect(maskCompositeDetailLine(report)).toBe(
      'Edge: feather · Blend: poisson · Color: matched · Seam: clear',
    )
  })
})

describe('mask composite report blending tokens', () => {
  it('renders simple mode as plain feather with its reason', () => {
    const report = MaskCompositeReportSchema.parse({
      blending: 'simple',
      edge: 'matting',
      blend: 'poisson',
      color: 'none',
      seam: 'skipped',
      seamReason: 'simple mode',
    })

    expect(maskCompositeDetailLine(report)).toBe(
      'Edge: feather · Blend: feather · Color: not matched · Seam: skipped (simple mode)',
    )
  })

  it('renders the natural border mix and structure seam', () => {
    const guide = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'structure',
    })

    const plane = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'none',
      seam: 'structure',
    })

    expect(maskCompositeDetailTokens(guide)).toEqual([
      'Edge: feather',
      'Blend: border mix',
      'Color: matched',
      'Seam: structure',
    ])

    expect(maskCompositeDetailLine(guide)).toBe(
      'Edge: feather · Blend: border mix · Color: matched · Seam: structure',
    )

    expect(maskCompositeDetailLine(plane)).toBe(
      'Edge: feather · Blend: border mix · Color: not matched · Seam: structure',
    )
  })

  it('still parses a legacy natural report with the skipped seam token', () => {
    const legacy = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'skipped',
    })

    expect(legacy.seam).toBe('skipped')

    expect(maskCompositeDetailLine(legacy)).toBe(
      'Edge: feather · Blend: border mix · Color: matched · Seam: skipped',
    )
  })
})

describe('mask composite light token', () => {
  it('renders the literal spread and unchanged light tokens for natural reports', () => {
    const spread = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'structure',
      light: 'spread',
    })

    expect(spread).toMatchObject({ light: 'spread' })
    expect(maskCompositeDetailTokens(spread)).toContain('Light: spread')
    expect(maskCompositeDetailLine(spread)).toContain('Light: spread')

    const unchanged = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'structure',
      light: 'unchanged',
    })

    expect(unchanged).toMatchObject({ light: 'unchanged' })
    expect(maskCompositeDetailTokens(unchanged)).toContain('Light: unchanged')
    expect(maskCompositeDetailLine(unchanged)).toContain('Light: unchanged')
  })

  it('omits the light token in simple mode and in older records without the field', () => {
    const simple = MaskCompositeReportSchema.parse({
      blending: 'simple',
      edge: 'feather',
      blend: 'feather',
      color: 'none',
      seam: 'skipped',
      seamReason: 'simple mode',
      light: 'spread',
    })

    expect(maskCompositeDetailLine(simple)).not.toContain('Light:')

    const legacy = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'structure',
    })

    expect(legacy).not.toHaveProperty('light')
    expect(maskCompositeDetailLine(legacy)).not.toContain('Light:')
  })
})

describe('mask composite align token', () => {
  it('renders the optional alignment token and keeps legacy reports without it', () => {
    const aligned = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'structure',
      align: { shiftX: 1.25, shiftY: -0.5, scale: 1.01 },
    })

    expect(aligned.align).toEqual({ shiftX: 1.25, shiftY: -0.5, scale: 1.01 })

    expect(maskCompositeDetailTokens(aligned)).toEqual([
      'Edge: feather',
      'Blend: border mix',
      'Align: 1.25px, -0.50px, scale 1.010',
      'Color: matched',
      'Seam: structure',
    ])

    const identity = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'structure',
      align: { shiftX: -0.001, shiftY: 0, scale: 1 },
    })

    expect(maskCompositeDetailLine(identity)).toBe(
      'Edge: feather · Blend: border mix · Align: 0.00px, 0.00px, scale 1.000 · Color: matched · Seam: structure',
    )

    const legacy = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'matched',
      seam: 'structure',
    })

    expect(legacy.align).toBeUndefined()

    expect(maskCompositeDetailLine(legacy)).toBe(
      'Edge: feather · Blend: border mix · Color: matched · Seam: structure',
    )
  })
})
