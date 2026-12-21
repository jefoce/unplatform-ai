import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { MASK_BLEND_METHOD, MASK_BLEND_METHODS } from './blend-method'
import { MASK_BLENDING_MODES } from './blending'

const MASK_EDGE_SOURCES = ['matting', 'feather', 'difference'] as const
const MASK_COLOR_STATES = ['matched', 'none'] as const
const MASK_SEAM_STATES = ['repaired', 'clear', 'skipped', 'matched'] as const
const MASK_GRAIN_SKIP_REASONS = ['clean-source', 'tiny-mask', 'no-ring'] as const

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

interface EdgeTokenParams {
  report: MaskCompositeReport
  isSimple: boolean
}

interface BlendTokenParams {
  report: MaskCompositeReport
  isSimple: boolean
}

function edgeToken(params: EdgeTokenParams): string {
  const { report, isSimple } = params

  if (isSimple) {
    return 'Edge: feather'
  }

  if (report.edge === 'matting') {
    return 'Edge: matting'
  }

  if (report.edge === 'difference') {
    return 'Edge: difference'
  }

  if (!isNil(report.edgeFallback)) {
    return `Edge: feather (Matting unavailable: ${report.edgeFallback})`
  }

  return 'Edge: feather'
}

function blendToken(params: BlendTokenParams): string {
  const { report, isSimple } = params

  if (isSimple) {
    return 'feather'
  }

  const storedBlend = report.blend ?? MASK_BLEND_METHOD

  if (storedBlend === 'border') {
    return 'border mix'
  }

  return storedBlend
}

function colorToken(report: MaskCompositeReport): string {
  if (report.color === 'none') {
    return 'not matched'
  }

  return 'matched'
}

/**
 * Detail tokens for the composite report: Edge, Blend, Color and Seam.
 */
export function maskCompositeDetailTokens(report: MaskCompositeReport): string[] {
  const isSimple = report.blending === 'simple'
  const edge = edgeToken({ report, isSimple })
  const blend = blendToken({ report, isSimple })

  return [edge, `Blend: ${blend}`, `Color: ${colorToken(report)}`, seamToken(report)]
}

export function maskCompositeDetailLine(report: MaskCompositeReport): string {
  return maskCompositeDetailTokens(report).join(' · ')
}
