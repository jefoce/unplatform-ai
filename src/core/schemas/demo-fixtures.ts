import { isNil } from 'lodash-es'
import { z } from 'zod'

import { RECORD_KINDS } from '../feed/grid-item'
import { isOneOf } from '../guards'
import { MEDIA_KINDS } from '../media/media-types'
import {
  UpaiDurationSchema,
  UpaiFramesSchema,
  UpaiPromptSchema,
  UpaiReferenceCountsSchema,
  UpaiSizeMapSchema,
} from '../protocol/upai'
import { SECRET_NAMES } from '../secret-names'
import { TOOL_ROLES } from '../tools/tool-types'

export const DEMO_FIXTURE_VERSION = 1

const DemoMediaOutputSchema = z
  .object({
    video: z.string().min(1).optional(),
    preview: z.string().min(1).optional(),
    images: z.array(z.string().min(1)).optional(),
  })
  .refine(
    (output) => {
      const hasVideo = !isNil(output.video)
      const hasImages = !isNil(output.images)

      return hasVideo !== hasImages
    },
    { message: 'use video or images, not both' },
  )

export type DemoMediaOutput = z.infer<typeof DemoMediaOutputSchema>

const DemoTimelineSchema = z.object({
  pendingMs: z.number().int().min(0),
  runningMs: z.number().int().min(0),
  progressSteps: z.array(z.number().min(0).max(100)).optional(),
})

export type DemoTimeline = z.infer<typeof DemoTimelineSchema>

const DemoFixtureIdMatchSchema = z.object({ fixtureId: z.string().min(1) })

const DemoPromptMatchSchema = z.object({
  presetId: z.string().min(1),
  prompt: z.string().min(1),
})

const DemoGenerationMatchSchema = z.union([DemoFixtureIdMatchSchema, DemoPromptMatchSchema])

export type DemoGenerationMatch = z.infer<typeof DemoGenerationMatchSchema>

const DemoGenerationSchema = z.object({
  kind: z.enum(RECORD_KINDS),
  match: DemoGenerationMatchSchema,
  output: DemoMediaOutputSchema,
  timeline: DemoTimelineSchema,
})

export type DemoGeneration = z.infer<typeof DemoGenerationSchema>

const DemoToolRecordSourceSchema = z.object({
  recordId: z.string().min(1),
  versionId: z.string().min(1).optional(),
})

const DemoToolUploadSourceSchema = z.object({ uploadId: z.string().min(1) })

const DemoToolSourceSchema = z.union([DemoToolRecordSourceSchema, DemoToolUploadSourceSchema])

export type DemoToolSource = z.infer<typeof DemoToolSourceSchema>

const DemoToolOptionsSchema = z.record(z.string(), z.union([z.string(), z.number()]))

export type DemoToolOptions = z.infer<typeof DemoToolOptionsSchema>

const DemoToolSchema = z.object({
  tool: z.enum(TOOL_ROLES),
  source: DemoToolSourceSchema,
  options: DemoToolOptionsSchema.optional(),
  kind: z.enum(RECORD_KINDS),
  output: z.string().min(1),
  runningMs: z.number().int().min(0),
  mask: z.string().min(1).optional(),
})

export type DemoTool = z.infer<typeof DemoToolSchema>

/**
 * Partial UPAI capabilities a demo custom model overrides.
 * Field schemas come from the protocol, unknown keys fail.
 */
const DemoCapabilitiesSchema = z
  .object({
    frames: UpaiFramesSchema.optional(),
    references: UpaiReferenceCountsSchema.optional(),
    duration: UpaiDurationSchema.optional(),
    fps: z.number().optional(),
    resolutions: z.array(z.string()).optional(),
    aspect_ratios: z.array(z.string()).optional(),
    sizes: UpaiSizeMapSchema.optional(),
    prompt: UpaiPromptSchema.optional(),
  })
  .strict()

export type DemoCapabilities = z.infer<typeof DemoCapabilitiesSchema>

const DemoCustomModelSchema = z.object({
  kind: z.enum(RECORD_KINDS),
  presetId: z.string().min(1),
  title: z.string().min(1),
  capabilities: DemoCapabilitiesSchema.optional(),
})

export type DemoCustomModel = z.infer<typeof DemoCustomModelSchema>

const DemoCustomRunSchema = z.object({
  match: DemoGenerationMatchSchema,
  output: DemoMediaOutputSchema,
  timeline: DemoTimelineSchema,
})

export type DemoCustomRun = z.infer<typeof DemoCustomRunSchema>

const DemoCustomEndpointSchema = z.object({
  badge: z.string().min(1),
  title: z.string().min(1),
  models: z.array(DemoCustomModelSchema).min(1),
  runs: z.array(DemoCustomRunSchema),
})

export type DemoCustomEndpoint = z.infer<typeof DemoCustomEndpointSchema>

const DemoSettingsSchema = z
  .object({
    secrets: z.record(z.string(), z.string().min(1)),
  })
  .superRefine((settings, context) => {
    for (const name of Object.keys(settings.secrets)) {
      if (!isOneOf(SECRET_NAMES, name)) {
        context.addIssue({
          code: 'custom',
          path: ['secrets', name],
          message: 'unknown secret name',
        })
      }
    }
  })

export type DemoSettings = z.infer<typeof DemoSettingsSchema>

const DemoUploadSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(MEDIA_KINDS),
  file: z.string().min(1),
  originalName: z.string().min(1),
})

export type DemoUpload = z.infer<typeof DemoUploadSchema>

/**
 * The fixtures file named by `DEMO_FIXTURES`.
 * Every output path is relative to `STORAGE_ROOT` and checked at boot.
 */
export const DemoFixturesSchema = z.object({
  version: z.literal(DEMO_FIXTURE_VERSION),
  settings: DemoSettingsSchema,
  generations: z.array(DemoGenerationSchema),
  tools: z.array(DemoToolSchema),
  customEndpoint: DemoCustomEndpointSchema,
  uploads: z.array(DemoUploadSchema).optional(),
})

export type DemoFixtures = z.infer<typeof DemoFixturesSchema>
