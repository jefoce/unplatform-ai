import { z } from 'zod'

import { FLATTEN_COLORS, IMAGE_FORMATS } from '../media/media-types'
import { RESOLVED_TRANSPORTS } from '../presets/common/transport'
import { VIDEO_QUALITIES } from '../presets/video/types'
import { UPAI_WAITING_ON } from '../protocol/upai'
import { PROVIDER_KIND_IDS } from '../providers/types'
import { SceneRefSchema } from '../scene/scene-settings'
import { ToolOriginSchema } from '../tools/tool-origin'
import { AttachedToSchema } from './attached-to'
import { EditsSummarySchema } from './edit-stack'
import { LocalRunSchema } from './local-run'
import { PresetSnapshotSchema } from './preset-snapshot'
import { RecordSourceSchema } from './record-source'
import { storedEnum } from './stored-enum'
import { ToolItemMetaSchema } from './tool-item-meta'
import { MediaKindSchema, UploadSourceSchema } from './upload-item'

export const GENERATOR_TABS = ['frames', 'references', 'edit'] as const

const StoredGeneratorTabSchema = storedEnum(GENERATOR_TABS)

export type GeneratorTab = (typeof GENERATOR_TABS)[number] | 'unknown'

export const JOB_STATUSES = [
  'submitting',
  'pending',
  'in_progress',
  'completed',
  'failed',
  'cancelled',
  'expired',
] as const

const StoredJobStatusSchema = storedEnum(JOB_STATUSES)

export type JobStatus = (typeof JOB_STATUSES)[number] | 'unknown'

export const PRICE_SOURCES = ['live', 'fallback', 'mock', 'local', 'unknown'] as const

const StoredPriceSourceSchema = storedEnum(PRICE_SOURCES)

export type PriceSource = (typeof PRICE_SOURCES)[number]

export const FrameSlotsSchema = z.object({
  start: z.string().nullable(),
  end: z.string().nullable(),

  /** Sound the clip follows and keeps. Only for a model that takes it along with frames. */
  audio: z.string().nullish(),
})

const AspectChoiceSchema = z.string()
const ResolutionSchema = z.string()

export const VideoQualitySchema = z.enum(VIDEO_QUALITIES)

const GenerationInputSchema = z.object({
  presetId: z.string(),
  tab: StoredGeneratorTabSchema,
  prompt: z.string(),
  audio: z.boolean(),
  duration: z.number(),
  aspectRatio: AspectChoiceSchema,
  resolution: ResolutionSchema,
  quality: storedEnum(VIDEO_QUALITIES).nullable().default(null),
  frames: FrameSlotsSchema,
  references: z.array(z.string()),

  /**
   * Upload of the clip an edit changes. Only the Edit tab sets it.
   */
  editSource: z.string().nullable().optional(),
  seed: z.number().nullable(),
  local: LocalRunSchema.nullish(),
})

export type GenerationInput = z.infer<typeof GenerationInputSchema>

export const RecordPresetSchema = z.object({
  id: z.string(),
  title: z.string(),
  slug: z.string(),
})

export type RecordPreset = z.infer<typeof RecordPresetSchema>

export const RecordSubmitSchema = z.object({
  stage: storedEnum(['grace', 'uploading', 'sending'] as const),
  notBefore: z.string().optional(),
  progress: z.number().optional(),
})

export type RecordSubmit = z.infer<typeof RecordSubmitSchema>

export const RecordProgressSchema = z.object({
  percent: z.number().min(0).max(100),
  queuePosition: z.number().int().nullable(),
  waitingOn: storedEnum(UPAI_WAITING_ON).nullable(),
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
  durationSec: z.number().optional(),
  transport: storedEnum(RESOLVED_TRANSPORTS).optional(),
  sentWidth: z.number().optional(),
  sentHeight: z.number().optional(),
  sentBytes: z.number().optional(),
  format: storedEnum(IMAGE_FORMATS).optional(),
  flattened: storedEnum(FLATTEN_COLORS).optional(),

  /** Full 3D settings of the reference, as they were when the run started. */
  scene: SceneRefSchema.optional(),
})

export type SnapshotItem = z.infer<typeof SnapshotItemSchema>

export const InputSnapshotSchema = z.record(z.string(), SnapshotItemSchema)

export type InputSnapshot = z.infer<typeof InputSnapshotSchema>

const GenerationCostSchema = z.object({
  currency: z.literal('USD'),
  pricePerSec: z.number().nullable(),
  priceSource: StoredPriceSourceSchema,
  estimatedUsd: z.number().nullable(),
  actualUsd: z.number().nullable(),

  /**
   * Pricing formula version that wrote this cost. Old records read 0.
   */
  pricingVersion: z.number().default(0),

  /**
   * Fingerprint of the provider lines used for the estimate. Missing on old records.
   */
  rateStamp: z.string().optional(),

  /**
   * Reference video seconds billed with this run. Missing on old records.
   */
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
  status: StoredJobStatusSchema,
  provider: storedEnum(PROVIDER_KIND_IDS).default('openrouter'),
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

  /**
   * Set when an edit writes its result into another record's versions.
   */
  attachedTo: AttachedToSchema.optional(),
  origin: ToolOriginSchema.optional(),
  tool: ToolItemMetaSchema.optional(),
  error: z.string().optional(),
  errorStatus: z.number().optional(),
})

export type GenerationRecord = z.infer<typeof GenerationRecordSchema>
