import { z } from 'zod'

import { MASK_FEATHER_MAX_PX, MASK_GROW_MAX_PX } from '../constants'

const TOOL_EDGE_MODES = ['soft', 'hard'] as const

export type ToolEdgeMode = (typeof TOOL_EDGE_MODES)[number]

const ToolPointSchema = z.object({
  x: z.number().min(0),
  y: z.number().min(0),
  label: z.union([z.literal(0), z.literal(1)]),
})

const ToolBoxSchema = z.object({
  x0: z.number().min(0),
  y0: z.number().min(0),
  x1: z.number().min(0),
  y1: z.number().min(0),
})

export const UpscaleToolInputSchema = z.object({
  scale: z.union([z.literal(2), z.literal(4)]),
})

export type UpscaleToolInput = z.infer<typeof UpscaleToolInputSchema>

export const RemoveBackgroundToolInputSchema = z.object({
  edge: z.enum(TOOL_EDGE_MODES),
})

export type RemoveBackgroundToolInput = z.infer<typeof RemoveBackgroundToolInputSchema>

export const SegmentToolInputSchema = z.object({
  points: z.array(ToolPointSchema),
  boxes: z.array(ToolBoxSchema),
})

export type SegmentToolInput = z.infer<typeof SegmentToolInputSchema>

export const MaskApplyToolInputSchema = z.object({
  maskIds: z.array(z.string()).min(1),
  invert: z.boolean(),
  grow: z.number().min(-MASK_GROW_MAX_PX).max(MASK_GROW_MAX_PX),
  feather: z.number().min(0).max(MASK_FEATHER_MAX_PX),
})

export type MaskApplyToolInput = z.infer<typeof MaskApplyToolInputSchema>

export const ToolInputsSchema = z.union([
  UpscaleToolInputSchema,
  RemoveBackgroundToolInputSchema,
  SegmentToolInputSchema,
  MaskApplyToolInputSchema,
])

export type ToolInputs = z.infer<typeof ToolInputsSchema>
