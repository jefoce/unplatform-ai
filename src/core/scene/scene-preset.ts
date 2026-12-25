import { z } from 'zod'

import { BodyPoseSchema } from './body-pose'
import { CameraMoveSchema } from './camera-moves'
import { FACE_SHAPES } from './face-shapes'
import { isPullName, SOFT_NAMES } from './face-warps'

/**
 * Weight 0..1 per ARKit shape or stretch effect, -1..1 per direction of a skin
 * pull. What is missing is 0.
 */
export const FaceWeightsSchema = z
  .partialRecord(z.enum([...FACE_SHAPES, ...SOFT_NAMES]), z.number().min(-1).max(1))
  .refine((weights) => {
    return Object.entries(weights).every(([name, weight]) => {
      return isPullName(name) || weight >= 0
    })
  }, 'Only skin pulls can be negative')

export type FaceWeights = z.infer<typeof FaceWeightsSchema>

const PresetBaseSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().trim().min(1).max(60),
})

export const ExpressionPresetSchema = PresetBaseSchema.extend({
  type: z.literal('expression'),
  weights: FaceWeightsSchema,
})

export const PosePresetSchema = PresetBaseSchema.extend({
  type: z.literal('pose'),
  pose: BodyPoseSchema,
})

const CameraPresetSchema = PresetBaseSchema.extend({
  type: z.literal('camera'),
  move: CameraMoveSchema,
})

/** One preset of a part. Built-in and user presets share this shape. */
export const ScenePresetSchema = z.discriminatedUnion('type', [
  ExpressionPresetSchema,
  PosePresetSchema,
  CameraPresetSchema,
])

export type ExpressionPreset = z.infer<typeof ExpressionPresetSchema>
export type PosePreset = z.infer<typeof PosePresetSchema>
export type CameraPreset = z.infer<typeof CameraPresetSchema>

const MAX_PRESETS_PER_FILE = 500

/** Import and export file: plain JSON with the same presets. */
export const ScenePresetFileSchema = z.object({
  format: z.literal('unplatform-ai/scene-presets'),
  presets: z.array(ScenePresetSchema).max(MAX_PRESETS_PER_FILE),
})
