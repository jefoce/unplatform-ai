import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { MASK_BLEND_METHOD, MASK_BLEND_METHODS } from './blend-method'
import { MASK_BLENDING_MODES } from './blending'

const MASK_EDGE_SOURCES = ['matting', 'feather', 'difference'] as const
const MASK_COLOR_STATES = ['matched', 'none'] as const
const MASK_SEAM_STATES = ['repaired', 'clear', 'skipped', 'matched', 'structure'] as const
const MASK_GRAIN_SKIP_REASONS = ['clean-source', 'tiny-mask', 'no-ring'] as const

const MASK_DOF_DEPTH_STATES = ['guarded', 'skipped', 'unavailable'] as const
const MASK_TONE_STATES = ['matched', 'none'] as const
const MASK_LIGHT_STATES = ['spread', 'unchanged'] as const
const MASK_REPAIR_STATES = ['lama', 'skipped'] as const

export type MaskToneState = (typeof MASK_TONE_STATES)[number]

export type MaskDofDepthState = (typeof MASK_DOF_DEPTH_STATES)[number]

export type MaskLightState = (typeof MASK_LIGHT_STATES)[number]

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
 * Estimated model alignment applied before a natural composite.
 */
const MaskCompositeAlignSchema = z.object({
  shiftX: z.number(),
  shiftY: z.number(),
  scale: z.number().positive(),
})

/**
 * Defocus blur match, adaptive border band and optional depth guard.
 */
const MaskCompositeDofSchema = z.object({
  blurPx: z.number().nonnegative(),
  blurTiles: z.number().int().nonnegative(),
  bandBasePx: z.number().nonnegative(),
  bandMaxPx: z.number().nonnegative(),
  depth: z.enum(MASK_DOF_DEPTH_STATES),
})

export type MaskCompositeDof = z.infer<typeof MaskCompositeDofSchema>

/**
 * Last-resort ring repair after the Natural border blend.
 */
const MaskCompositeRepairSchema = z.object({
  state: z.enum(MASK_REPAIR_STATES),
  reason: z.string().min(1).optional(),
})

export type MaskCompositeRepair = z.infer<typeof MaskCompositeRepairSchema>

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
  align: MaskCompositeAlignSchema.optional(),
  grain: MaskCompositeGrainSchema.optional(),
  dof: MaskCompositeDofSchema.optional(),
  tone: z.enum(MASK_TONE_STATES).optional(),
  light: z.enum(MASK_LIGHT_STATES).optional(),
  repair: MaskCompositeRepairSchema.optional(),
})

export type MaskCompositeReport = z.infer<typeof MaskCompositeReportSchema>

type MaskCompositeAlign = z.infer<typeof MaskCompositeAlignSchema>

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

function fixedText(value: number, digits: number): string {
  const threshold = 0.5 * 10 ** -digits
  const normalized = Math.abs(value) < threshold ? 0 : value

  return normalized.toFixed(digits)
}

function alignToken(align: MaskCompositeAlign): string {
  return `Align: ${fixedText(align.shiftX, 2)}px, ${fixedText(align.shiftY, 2)}px, scale ${fixedText(align.scale, 3)}`
}

function dofToken(dof: MaskCompositeDof): string {
  const band =
    dof.bandMaxPx > dof.bandBasePx ? `${dof.bandBasePx}-${dof.bandMaxPx}` : `${dof.bandBasePx}`

  return `Dof: band ${band}px, blur ${dof.blurPx}px, depth ${dof.depth}`
}

function toneToken(tone: MaskToneState): string {
  if (tone === 'none') {
    return 'not matched'
  }

  return 'matched'
}

function repairToken(repair: MaskCompositeRepair): string {
  if (isEmpty(repair.reason)) {
    return `Repair: ${repair.state}`
  }

  return `Repair: ${repair.state} (${repair.reason})`
}

/**
 * Detail tokens for the composite report: Edge, Blend, Align, Color, Seam
 * and the optional Dof, Tone, Light and Repair steps.
 */
export function maskCompositeDetailTokens(report: MaskCompositeReport): string[] {
  const isSimple = report.blending === 'simple'
  const edge = edgeToken({ report, isSimple })
  const blend = blendToken({ report, isSimple })
  const tokens = [edge, `Blend: ${blend}`]

  if (!isNil(report.align)) {
    tokens.push(alignToken(report.align))
  }

  tokens.push(`Color: ${colorToken(report)}`, seamToken(report))

  if (!isNil(report.dof)) {
    tokens.push(dofToken(report.dof))
  }

  if (!isNil(report.tone)) {
    tokens.push(`Tone: ${toneToken(report.tone)}`)
  }

  if (!isSimple && !isNil(report.light)) {
    tokens.push(`Light: ${report.light}`)
  }

  if (!isNil(report.repair)) {
    tokens.push(repairToken(report.repair))
  }

  return tokens
}

export function maskCompositeDetailLine(report: MaskCompositeReport): string {
  return maskCompositeDetailTokens(report).join(' · ')
}
