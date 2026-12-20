import { isNil } from 'lodash-es'
import { z } from 'zod'

const MASK_EDGE_SOURCES = ['matting', 'feather'] as const

/**
 * Edge decision of the last mask composite, stored for the result details.
 * Absent on records saved before the matting edge existed.
 */
export const MaskCompositeReportSchema = z.object({
  edge: z.enum(MASK_EDGE_SOURCES),
  edgeModel: z.string().optional(),
  edgeFallback: z.string().optional(),
})

export type MaskCompositeReport = z.infer<typeof MaskCompositeReportSchema>

/**
 * Detail tokens for the composite report. Later steps append blend, colour
 * and seam tokens to the same line.
 */
export function maskCompositeDetailTokens(report: MaskCompositeReport): string[] {
  if (report.edge === 'matting') {
    return ['Edge: matting']
  }

  if (isNil(report.edgeFallback)) {
    return ['Edge: feather']
  }

  return ['Edge: feather', `Matting unavailable: ${report.edgeFallback}`]
}

export function maskCompositeDetailLine(report: MaskCompositeReport): string {
  return maskCompositeDetailTokens(report).join(' · ')
}
