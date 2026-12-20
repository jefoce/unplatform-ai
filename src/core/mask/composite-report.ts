import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { MASK_BLEND_METHOD, MASK_BLEND_METHODS } from './blend-method'
import { MASK_BLENDING_MODES } from './blending'

const MASK_EDGE_SOURCES = ['matting', 'feather', 'difference'] as const
const MASK_COLOR_STATES = ['matched', 'none'] as const
const MASK_SEAM_STATES = ['repaired', 'clear', 'skipped', 'matched'] as const
const MASK_GRAIN_SKIP_REASONS = ['clean-source', 'tiny-mask', 'no-ring'] as const

export type MaskSeamState = (typeof MASK_SEAM_STATES)[number]

/**
 * Grain and sharpness measurements of the last mask composite.
 */
const MaskCompositeGrainSchema = z.object({
  isMatched: z.boolean(),
  skipReason: z.enum(MASK_GRAIN_SKIP_REASONS).optional(),
  sourceNoise: z.number(),
  sourceSharpness: z.number(),
  modelNoise: z.number(),
  modelSharpness: z.number(),
  grainSigma: z.number(),
  sharpenAmount: z.number(),
})

export type MaskCompositeGrain = z.infer<typeof MaskCompositeGrainSchema>

export type MaskGrainSkipReason = (typeof MASK_GRAIN_SKIP_REASONS)[number]

/**
 * Edge decision, blend, seam repair and grain match of the last mask
 * composite, stored for the result details. Absent fields on older records.
 */
export const MaskCompositeReportSchema = z.object({
  blending: z.enum(MASK_BLENDING_MODES).optional(),
  edge: z.enum(MASK_EDGE_SOURCES),
  edgeModel: z.string().optional(),
  edgeFallback: z.string().optional(),
  blend: z.enum(MASK_BLEND_METHODS).optional(),
  color: z.enum(MASK_COLOR_STATES).optional(),
  seam: z.enum(MASK_SEAM_STATES).optional(),
  seamReason: z.string().optional(),
  grain: MaskCompositeGrainSchema.optional(),
})

export type MaskCompositeReport = z.infer<typeof MaskCompositeReportSchema>

function seamStateOf(report: MaskCompositeReport): string {
  // Legacy records stored matched before the seam check existed.
  if (isNil(report.seam) || report.seam === 'matched') {
    return 'clear'
  }

  return report.seam
}

function seamToken(report: MaskCompositeReport): string {
  const state = seamStateOf(report)

  if (isEmpty(report.seamReason)) {
    return `Seam: ${state}`
  }

  return `Seam: ${state} (${report.seamReason})`
}

/**
 * Detail tokens for the composite report: Edge, Blend, Color and Seam.
 */
export function maskCompositeDetailTokens(report: MaskCompositeReport): string[] {
  const isSimple = report.blending === 'simple'
  let edge = 'Edge: feather'

  if (!isSimple && report.edge === 'matting') {
    edge = 'Edge: matting'
  } else if (!isSimple && report.edge === 'difference') {
    edge = 'Edge: difference'
  } else if (!isSimple && !isNil(report.edgeFallback)) {
    edge = `Edge: feather (Matting unavailable: ${report.edgeFallback})`
  }

  const storedBlend = report.blend ?? MASK_BLEND_METHOD
  const blend = isSimple ? 'feather' : storedBlend
  let color = 'matched'

  if (report.color === 'none') {
    color = 'not matched'
  }

  return [edge, `Blend: ${blend}`, `Color: ${color}`, seamToken(report)]
}

export function maskCompositeDetailLine(report: MaskCompositeReport): string {
  return maskCompositeDetailTokens(report).join(' · ')
}
