import { z } from 'zod'

import { FLATTEN_COLORS, IMAGE_FORMATS } from '../media/media-types'
import { RESOLVED_TRANSPORTS } from '../presets/common/transport'
import { VIDEO_QUALITIES } from '../presets/video/types'
import { UPAI_WAITING_ON } from '../protocol/upai'
import { PROVIDER_KIND_IDS } from '../providers/types'
import { ToolOriginSchema } from '../tools/tool-origin'
import { EditsSummarySchema } from './edit-stack'
import { PresetSnapshotSchema } from './preset-snapshot'
import { RecordSourceSchema } from './record-source'
import { ToolItemMetaSchema } from './tool-item-meta'
import { MediaKindSchema, UploadSourceSchema } from './upload-item'

export const GENERATOR_TABS = ['frames', 'references'] as const

const GeneratorTabSchema = z.enum(GENERATOR_TABS)

export type GeneratorTab = z.infer<typeof GeneratorTabSchema>

export const JOB_STATUSES = [
  'submitting',
  'pending',
  'in_progress',
  'completed',
  'failed',
  'cancelled',
  'expired',
] as const

const JobStatusSchema = z.enum(JOB_STATUSES)

export type JobStatus = z.infer<typeof JobStatusSchema>

export const PRICE_SOURCES = ['live', 'fallback', 'mock', 'local', 'unknown'] as const

const PriceSourceSchema = z.enum(PRICE_SOURCES)

export type PriceSource = z.infer<typeof PriceSourceSchema>

export const FrameSlotsSchema = z.object({
  start: z.string().nullable(),
  end: z.string().nullable(),
})

const AspectChoiceSchema = z.string()
const ResolutionSchema = z.string()

export const VideoQualitySchema = z.enum(VIDEO_QUALITIES)

const GenerationInputSchema = z.object({
  presetId: z.string(),
  tab: GeneratorTabSchema,
  prompt: z.string(),
  audio: z.boolean(),
  duration: z.number(),
  aspectRatio: AspectChoiceSchema,
  resolution: ResolutionSchema,
  quality: VideoQualitySchema.nullable().default(null),
  frames: FrameSlotsSchema,
  references: z.array(z.string()),
  seed: z.number().nullable(),
})

export type GenerationInput = z.infer<typeof GenerationInputSchema>

export const RecordPresetSchema = z.object({
  id: z.string(),
  title: z.string(),
  slug: z.string(),
})

export type RecordPreset = z.infer<typeof RecordPresetSchema>

export const RecordSubmitSchema = z.object({
  stage: z.enum(['grace', 'uploading', 'sending']),
  notBefore: z.string().optional(),
  progress: z.number().optional(),
})

export type RecordSubmit = z.infer<typeof RecordSubmitSchema>

export const RecordProgressSchema = z.object({
  percent: z.number().min(0).max(100),
  queuePosition: z.number().int().nullable(),
  waitingOn: z.enum(UPAI_WAITING_ON).nullable(),
})

export type RecordProgress = z.infer<typeof RecordProgressSchema>

export const RecordJobSchema = z.object({
  id: z.string(),
  generationId: z.string().optional(),
  submittedAt: z.string(),
  startedAt: z.string().optional(),
  completedAt: z.string().optional(),
  expiresAt: z.number().optional(),
})

export type RecordJob = z.infer<typeof RecordJobSchema>

const RecordDownloadSchema = z.object({
  startedAt: z.string(),
})

export type RecordDownload = z.infer<typeof RecordDownloadSchema>

const RecordOutputSchema = z.object({
  video: z.string(),
  preview: z.string().nullable().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  durationSec: z.number().optional(),
  bytes: z.number().optional(),
  hasAlpha: z.boolean().optional(),
})

export type RecordOutput = z.infer<typeof RecordOutputSchema>

const SnapshotItemSchema = z.object({
  kind: MediaKindSchema,
  originalName: z.string(),
  source: UploadSourceSchema,
  target: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  transport: z.enum(RESOLVED_TRANSPORTS).optional(),
  sentWidth: z.number().optional(),
  sentHeight: z.number().optional(),
  sentBytes: z.number().optional(),
  format: z.enum(IMAGE_FORMATS).optional(),
  flattened: z.enum(FLATTEN_COLORS).optional(),
})

export type SnapshotItem = z.infer<typeof SnapshotItemSchema>

export const InputSnapshotSchema = z.record(z.string(), SnapshotItemSchema)

export type InputSnapshot = z.infer<typeof InputSnapshotSchema>

const GenerationCostSchema = z.object({
  currency: z.literal('USD'),
  pricePerSec: z.number().nullable(),
  priceSource: PriceSourceSchema,
  estimatedUsd: z.number().nullable(),
  actualUsd: z.number().nullable(),

  /** Reference video seconds billed with this run. Missing on old records. */
  referenceSeconds: z.number().optional(),
  isByok: z.boolean().nullable(),
  billed: z.boolean().nullable(),
})

export type GenerationCost = z.infer<typeof GenerationCostSchema>

/**
 * One generation stored in `videos/<uuid>.json`.
 */
export const GenerationRecordSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),

  /**
   * Latest activity time, kept in sync from the newest edit version.
   */
  activityAt: z.string().optional(),
  status: JobStatusSchema,
  provider: z.enum(PROVIDER_KIND_IDS).default('openrouter'),
  source: RecordSourceSchema.optional(),
  input: GenerationInputSchema,
  preset: RecordPresetSchema,
  presetSnapshot: PresetSnapshotSchema.optional(),
  inputsSnapshot: InputSnapshotSchema,
  submit: RecordSubmitSchema.optional(),
  progress: RecordProgressSchema.optional(),
  job: RecordJobSchema.optional(),
  download: RecordDownloadSchema.optional(),
  downloadFailed: z.boolean().nullish(),
  seedUsed: z.number().nullable(),
  favorite: z.boolean(),
  cost: GenerationCostSchema,
  output: RecordOutputSchema.optional(),

  /**
   * False once the poster step ran, even when it produced no preview.
   */
  previewPending: z.boolean().optional(),

  /**
   * Version stack summary, kept in sync under the record lock.
   */
  edits: EditsSummarySchema.optional(),
  origin: ToolOriginSchema.optional(),
  tool: ToolItemMetaSchema.optional(),
  error: z.string().optional(),
  errorStatus: z.number().optional(),
})

export type GenerationRecord = z.infer<typeof GenerationRecordSchema>
