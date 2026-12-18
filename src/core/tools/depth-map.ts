import { z } from 'zod'

import { storedEnum } from '../schemas/stored-enum'

export const DEPTH_MODEL_ID = 'depth-anything-3-small'

export const DEPTH_MAP_DETAILS = ['standard', 'high'] as const

const DepthMapDetailSchema = z.enum(DEPTH_MAP_DETAILS)

const StoredDepthMapDetailSchema = storedEnum(DEPTH_MAP_DETAILS)

export type DepthMapDetail = (typeof DEPTH_MAP_DETAILS)[number]

export const DEPTH_MAP_DETAIL_LABELS: Record<DepthMapDetail, string> = {
  standard: 'Standard',
  high: 'High',
}

/**
 * Invert maps near to dark. Detail High runs the model at a larger input side.
 */
export const DepthMapToolInputSchema = z
  .object({
    invert: z.boolean(),
    detail: DepthMapDetailSchema,
  })
  .strict()

export const StoredDepthMapToolInputSchema = DepthMapToolInputSchema.extend({
  detail: StoredDepthMapDetailSchema,
})

export type DepthMapToolInputs = z.infer<typeof DepthMapToolInputSchema>
