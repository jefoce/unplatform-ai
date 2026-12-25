import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { MASK_FEATHER_MAX_PX, MASK_GROW_MAX_PX } from '../constants'
import { ModelIdSchema } from '../models/model-schema'
import { storedEnum } from '../schemas/stored-enum'
import { BlurFocusSchema, BlurStrengthSchema } from './blur-background'
import { CleanUpEngineSchema, StoredCleanUpEngineSchema } from './clean-up'
import { DepthMapToolInputSchema, StoredDepthMapToolInputSchema } from './depth-map'
import { RestoreKindSchema, StoredRestoreKindSchema } from './restore'
import { SmoothMotionModeSchema, StoredSmoothMotionModeSchema } from './smooth-motion'
import type { TOOL_ROLES } from './tool-types'

const TOOL_EDGE_MODES = ['soft', 'hard'] as const
const TOOL_POINT_LABELS = [0, 1] as const

export type ToolPointLabel = (typeof TOOL_POINT_LABELS)[number]

export type ToolEdgeMode = (typeof TOOL_EDGE_MODES)[number]

const ToolPointSchema = z.object({
  x: z.number().min(0),
  y: z.number().min(0),
  label: z.union([z.literal(TOOL_POINT_LABELS[0]), z.literal(TOOL_POINT_LABELS[1])]),
})

export type ToolPoint = z.infer<typeof ToolPointSchema>

const ToolBoxSchema = z.object({
  x1: z.number().min(0),
  y1: z.number().min(0),
  x2: z.number().min(0),
  y2: z.number().min(0),
})

export type ToolBox = z.infer<typeof ToolBoxSchema>

export const UpscaleToolInputSchema = z
  .object({
    scale: z.union([z.literal(2), z.literal(4)]),
    modelId: ModelIdSchema.optional(),
  })
  .strict()

export type UpscaleToolInput = z.infer<typeof UpscaleToolInputSchema>

export const RemoveBackgroundToolInputSchema = z
  .object({
    edge: z.enum(TOOL_EDGE_MODES),
    modelId: ModelIdSchema.optional(),
  })
  .strict()

const StoredRemoveBackgroundToolInputSchema = RemoveBackgroundToolInputSchema.extend({
  edge: storedEnum(TOOL_EDGE_MODES),
})

export type RemoveBackgroundToolInput = z.infer<typeof RemoveBackgroundToolInputSchema>

export const SegmentToolInputSchema = z
  .object({
    points: z.array(ToolPointSchema),
    box: ToolBoxSchema.optional(),
    modelId: ModelIdSchema.optional(),
  })
  .strict()
  .refine(
    (inputs) => {
      return !isEmpty(inputs.points) || !isNil(inputs.box)
    },
    { message: 'Add a point or a box', path: ['points'] },
  )

export type SegmentToolInput = z.infer<typeof SegmentToolInputSchema>

const InpaintToolInputSchema = z
  .object({
    prompt: z.string().max(2000),
  })
  .strict()

export const MaskApplyToolInputSchema = z
  .object({
    maskIds: z.array(z.string()).min(1),
    invert: z.boolean(),
    grow: z.number().min(-MASK_GROW_MAX_PX).max(MASK_GROW_MAX_PX),
    feather: z.number().min(0).max(MASK_FEATHER_MAX_PX),
  })
  .strict()

export type MaskApplyToolInput = z.infer<typeof MaskApplyToolInputSchema>

export const CleanUpToolInputSchema = z
  .object({
    engine: CleanUpEngineSchema,
    maskId: z.uuid().optional(),
    // Legacy records stored the mask as a PNG data URL.
    mask: z.string().min(1).optional(),
  })
  .strict()
  .refine(
    (inputs) => {
      return !isNil(inputs.maskId) || !isNil(inputs.mask)
    },
    { message: 'A mask is required', path: ['mask'] },
  )

const StoredCleanUpToolInputSchema = z
  .object({
    engine: StoredCleanUpEngineSchema,
    maskId: z.uuid().optional(),
    mask: z.string().min(1).optional(),
  })
  .strict()
  .refine(
    (inputs) => {
      return !isNil(inputs.maskId) || !isNil(inputs.mask)
    },
    { message: 'A mask is required', path: ['mask'] },
  )

export type CleanUpToolInput = z.infer<typeof CleanUpToolInputSchema>

export const RestoreToolInputSchema = z
  .object({
    kind: RestoreKindSchema,
  })
  .strict()

const StoredRestoreToolInputSchema = RestoreToolInputSchema.extend({
  kind: StoredRestoreKindSchema,
})

export const BlurBackgroundToolInputSchema = z
  .object({
    strength: BlurStrengthSchema,
    focus: BlurFocusSchema.optional(),
  })
  .strict()

/**
 * Grade keeps only its strength here. The other settings sit in the `grade` field beside
 * the inputs, because 0.6.1 refuses a record whose inputs it does not know.
 */
const GradeToolInputSchema = z
  .object({
    strength: z.number().min(0).max(100),
  })
  .strict()

export const SmoothMotionToolInputSchema = z
  .object({
    mode: SmoothMotionModeSchema,
  })
  .strict()

const StoredSmoothMotionToolInputSchema = SmoothMotionToolInputSchema.extend({
  mode: StoredSmoothMotionModeSchema,
})

export const ToolInputsSchema = z.union([
  UpscaleToolInputSchema,
  RemoveBackgroundToolInputSchema,
  SegmentToolInputSchema,
  MaskApplyToolInputSchema,
  InpaintToolInputSchema,
  CleanUpToolInputSchema,
  RestoreToolInputSchema,
  BlurBackgroundToolInputSchema,
  SmoothMotionToolInputSchema,
  DepthMapToolInputSchema,
])

export const StoredToolInputsSchema = z.union([
  UpscaleToolInputSchema,
  StoredRemoveBackgroundToolInputSchema,
  SegmentToolInputSchema,
  MaskApplyToolInputSchema,
  InpaintToolInputSchema,
  StoredCleanUpToolInputSchema,
  StoredRestoreToolInputSchema,
  BlurBackgroundToolInputSchema,
  StoredSmoothMotionToolInputSchema,
  StoredDepthMapToolInputSchema,
])

export type ToolInputs = z.infer<typeof StoredToolInputsSchema>

/**
 * Input schema for one role. Every object is strict, so a mask on an
 * upscale request fails here instead of being stripped.
 */
export const ToolInputSchemaByRole = {
  upscale: UpscaleToolInputSchema,
  remove_background: RemoveBackgroundToolInputSchema,
  segment: SegmentToolInputSchema,
  mask_apply: MaskApplyToolInputSchema,
  inpaint: InpaintToolInputSchema,
  upscale_video: UpscaleToolInputSchema,
  remove_background_video: RemoveBackgroundToolInputSchema,
  clean_up: CleanUpToolInputSchema,
  restore: RestoreToolInputSchema,
  restore_video: RestoreToolInputSchema,
  blur_background: BlurBackgroundToolInputSchema,
  smooth_motion: SmoothMotionToolInputSchema,
  depth_map: DepthMapToolInputSchema,
  depth_map_video: DepthMapToolInputSchema,
  grade: GradeToolInputSchema,
  grade_video: GradeToolInputSchema,
} satisfies Record<(typeof TOOL_ROLES)[number], z.ZodType>
