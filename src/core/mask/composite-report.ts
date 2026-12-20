import { isNil } from 'lodash-es'
import { z } from 'zod'

import { MASK_BLEND_METHODS } from './blend-method'

const MASK_EDGE_SOURCES = ['matting', 'feather'] as const

/**
 * Edge decision and blend of the last mask composite, stored for the result
 * details. Absent fields on records saved before each field existed.
 */
export const MaskCompositeReportSchema = z.object({
  edge: z.enum(MASK_EDGE_SOURCES),
  edgeModel: z.string().optional(),
  edgeFallback: z.string().optional(),
  blend: z.enum(MASK_BLEND_METHODS).optional(),
})

export type MaskCompositeReport = z.infer<typeof MaskCompositeReportSchema>

/**
 * Detail tokens for the composite report. Edge first, then the blend method.
 */
export function maskCompositeDetailTokens(report: MaskCompositeReport): string[] {
  const tokens: string[] = []

  if (report.edge === 'matting') {
    tokens.push('Edge: matting')
  } else {
    tokens.push('Edge: feather')

    if (!isNil(report.edgeFallback)) {
      tokens.push(`Matting unavailable: ${report.edgeFallback}`)
    }
  }

  if (!isNil(report.blend)) {
    tokens.push(`Blend: ${report.blend}`)
  }

  return tokens
}

export function maskCompositeDetailLine(report: MaskCompositeReport): string {
  return maskCompositeDetailTokens(report).join(' · ')
}
