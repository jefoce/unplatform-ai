import { isNil, omit } from 'lodash-es'
import { z } from 'zod'

import { IMAGE_COUNT_MAX, IMAGE_RECORD_COUNT_MAX, MASK_LIMIT, SEED_MAX } from '../constants'
import { isOneOf } from '../guards'
import { MaskDocValueSchema } from '../mask/areas'
import { MASK_BLENDING_MODES } from '../mask/blending'
import { MaskCompositeReportSchema } from '../mask/composite-report'
import { MaskFrameSchema, StoredMaskFrameSchema } from '../mask/frame'
import { MaskRegionSchema } from '../mask/regions'
import { MASK_TRANSPORTS } from '../mask/transport'
import { IMAGE_BACKGROUNDS, IMAGE_COMPLEXITIES, IMAGE_QUALITIES } from '../presets/image/types'
import { PRICE_UNITS } from '../pricing/types'
import { PROVIDER_KIND_IDS } from '../providers/types'
import { ToolOriginSchema } from '../tools/tool-origin'
import { EditsSummarySchema } from './edit-stack'
import {
  InputSnapshotSchema,
  PRICE_SOURCES,
  RecordJobSchema,
  RecordPresetSchema,
  RecordSubmitSchema,
} from './generation-record'
import { LocalRunSchema } from './local-run'
import { PresetSnapshotSchema } from './preset-snapshot'
import { RecordSourceSchema } from './record-source'
import { storedEnum } from './stored-enum'
import { ToolItemMetaSchema } from './tool-item-meta'

export const IMAGE_RECORD_STATUSES = [
  'submitting',
  'saving',
  'completed',
  'partial',
  'failed',
  'cancelled',
] as const

export type ImageRecordStatus = (typeof IMAGE_RECORD_STATUSES)[number] | 'unknown'

export const IMAGE_OUTPUT_STATUSES = ['pending', 'saved', 'failed'] as const
export type ImageOutputStatus = (typeof IMAGE_OUTPUT_STATUSES)[number]

export const IMAGE_OUTPUT_MEDIA_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
export type ImageOutputMediaType = (typeof IMAGE_OUTPUT_MEDIA_TYPES)[number]

const ImageOutputBaseSchema = z.object({
  id: z.uuid(),
  index: z.number().int().min(0),
})

const ImagePendingOutputSchema = ImageOutputBaseSchema.extend({
  status: z.literal('pending'),
})

const ImageSavedOutputSchema = ImageOutputBaseSchema.extend({
  status: z.literal('saved'),
  file: z.string(),
  mediaType: storedEnum(IMAGE_OUTPUT_MEDIA_TYPES),
  width: z.number(),
  height: z.number(),
  bytes: z.number(),
  favorite: z.boolean(),
  seed: z.number().nullable().default(null),
  hasAlpha: z.boolean().optional(),
})

export type ImageSavedOutput = z.infer<typeof ImageSavedOutputSchema>

const ImageFailedOutputSchema = ImageOutputBaseSchema.extend({
  status: z.literal('failed'),
  error: z.string(),
  errorStatus: z.number().optional(),
})

const ImageOutputSchema = z.discriminatedUnion('status', [
  ImagePendingOutputSchema,
  ImageSavedOutputSchema,
  ImageFailedOutputSchema,
])

export type ImageOutput = z.infer<typeof ImageOutputSchema>

const ImageMaskModeSchema = z.object({
  regions: z.array(MaskRegionSchema).max(MASK_LIMIT),
  transport: z.enum(MASK_TRANSPORTS),
  feather: z.number().int().min(0).optional(),
  blending: z.enum(MASK_BLENDING_MODES).optional(),
})

export type ImageMaskMode = z.infer<typeof ImageMaskModeSchema>

export const ImageInputSchema = z.object({
  presetId: z.string().min(1),
  prompt: z.string(),
  count: z.number().int().min(1).max(IMAGE_COUNT_MAX),
  aspectRatio: z.string(),
  resolution: z.string().nullable(),
  quality: z.enum(IMAGE_QUALITIES).nullable(),
  background: z.enum(IMAGE_BACKGROUNDS).nullable(),
  complexity: z.enum(IMAGE_COMPLEXITIES).nullable().optional(),
  references: z.array(z.string()),
  maskPrimaryImageId: z.string().nullable().optional(),
  maskRefIds: z.array(z.string()).optional(),
  masks: z.array(z.string()).optional(),
  maskMode: ImageMaskModeSchema.optional(),
  maskSourceRecordId: z.string().nullable().optional(),
  maskDoc: MaskDocValueSchema.nullable().optional(),
  maskFrame: MaskFrameSchema.optional(),
  seed: z.number().int().min(0).max(SEED_MAX).nullable(),
  local: LocalRunSchema.nullish(),
})

const StoredImageMaskModeSchema = z.object({
  regions: z.array(MaskRegionSchema).max(MASK_LIMIT),
  transport: storedEnum(MASK_TRANSPORTS),
  feather: z.number().int().min(0).optional(),
  blending: storedEnum(MASK_BLENDING_MODES).optional(),
})

export type StoredImageMaskMode = z.infer<typeof StoredImageMaskModeSchema>

export function knownImageMaskMode(
  mode: StoredImageMaskMode | undefined,
): ImageMaskMode | undefined {
  if (isNil(mode) || mode.transport === 'unknown') {
    return undefined
  }

  const { blending, ...rest } = mode

  if (isNil(blending) || blending === 'unknown') {
    return { ...rest, transport: mode.transport }
  }

  return { ...rest, transport: mode.transport, blending }
}

export const StoredImageInputSchema = z.object({
  presetId: z.string().min(1),
  prompt: z.string(),
  count: z.number().int().min(1).max(IMAGE_RECORD_COUNT_MAX),
  aspectRatio: z.string(),
  resolution: z.string().nullable(),
  quality: storedEnum(IMAGE_QUALITIES).nullable(),
  background: storedEnum(IMAGE_BACKGROUNDS).nullable(),
  complexity: storedEnum(IMAGE_COMPLEXITIES).nullable().optional(),
  references: z.array(z.string()),
  maskPrimaryImageId: z.string().nullable().optional(),
  maskRefIds: z.array(z.string()).optional(),
  masks: z.array(z.string()).optional(),
  maskMode: StoredImageMaskModeSchema.optional(),
  maskSourceRecordId: z.string().nullable().optional(),
  maskDoc: MaskDocValueSchema.nullable().optional(),
  maskFrame: StoredMaskFrameSchema.optional(),
  seed: z.number().int().min(0).max(SEED_MAX).nullable(),
  local: LocalRunSchema.nullish(),
})

export type ImageInput = z.infer<typeof ImageInputSchema>

export type ImageGenerationInput = z.infer<typeof StoredImageInputSchema>

/**
 * Strict submit input from a stored record, dropping server-derived fields and future enum values.
 */
export function knownImageInput(input: ImageGenerationInput): ImageInput {
  const { complexity, maskMode, ...rest } = omit(input, 'maskFrame')
  const quality = input.quality === 'unknown' ? null : input.quality
  const background = input.background === 'unknown' ? null : input.background
  const storedComplexity = complexity ?? null
  const safeComplexity = storedComplexity === 'unknown' ? null : storedComplexity

  const safe: ImageInput = {
    ...rest,
    count: Math.min(input.count, IMAGE_COUNT_MAX),
    quality,
    background,
  }

  if ('complexity' in input) {
    safe.complexity = safeComplexity
  }

  const knownMode = knownImageMaskMode(maskMode)

  if (!isNil(knownMode)) {
    safe.maskMode = knownMode
  }

  return safe
}

/**
 * Token usage a provider reports for one paid image call.
 * Every field is optional so an older record still parses.
 */
const ImageCostUsageSchema = z.object({
  generationId: z.string().nullish(),
  inputTextTokens: z.number().int().nonnegative().nullish(),
  inputImageTokens: z.number().int().nonnegative().nullish(),
  outputImageTokens: z.number().int().nonnegative().nullish(),
  reasoningTokens: z.number().int().nonnegative().nullish(),
  reportedCostUsd: z.number().nullish(),
})

export type ImageCostUsage = z.infer<typeof ImageCostUsageSchema>

const ImageCostSchema = z.object({
  currency: z.literal('USD'),
  unit: storedEnum(PRICE_UNITS),
  estimatedUsd: z.number().nullable(),
  actualUsd: z.number().nullable(),
  priceSource: storedEnum(PRICE_SOURCES),
  billed: z.boolean().nullable(),
  perImageUsd: z.number().optional(),
  isApproximate: z.boolean().optional(),

  /**
   * Pricing formula version that wrote this cost. Old records read 0.
   */
  pricingVersion: z.number().default(0),

  /**
   * Fingerprint of the provider lines used for the estimate. Missing on old records.
   */
  rateStamp: z.string().optional(),

  /**
   * True when an uncertain call may have reached the provider.
   */
  mayHaveBeenCharged: z.boolean().optional(),

  /**
   * Provider token usage, written when the actual cost finalizes.
   */
  usage: ImageCostUsageSchema.optional(),
})

export type ImageCost = z.infer<typeof ImageCostSchema>

/**
 * Numbers and debug files of one mask composite, kept for diagnosis.
 */
const MaskDebugSchema = z.object({
  marginPx: z.number().int().nonnegative(),
  grownPx: z.number().int().nonnegative(),
  fallbacks: z.number().int().nonnegative(),
  featherPx: z.number().int().nonnegative(),
  regionFile: z.string().optional(),
  alphaFile: z.string().optional(),
})

export type MaskDebug = z.infer<typeof MaskDebugSchema>

/**
 * Source record and version a mask run wrote its result into.
 * The record stays for billing but never becomes a History card.
 */
const AttachedToSchema = z.object({
  recordId: z.string().min(1),
  versionId: z.string().min(1),
})

export type AttachedTo = z.infer<typeof AttachedToSchema>

/**
 * One image generation stored in `images/<uuid>.json`.
 */
export const ImageRecordSchema = z.object({
  id: z.uuid(),
  createdAt: z.string(),
  updatedAt: z.string(),

  /**
   * Latest activity time, kept in sync from the newest edit version.
   */
  activityAt: z.string().optional(),
  status: storedEnum(IMAGE_RECORD_STATUSES),
  provider: storedEnum(PROVIDER_KIND_IDS).default('openrouter'),
  source: RecordSourceSchema.optional(),
  preset: RecordPresetSchema,
  presetSnapshot: PresetSnapshotSchema.optional(),
  input: StoredImageInputSchema,
  inputsSnapshot: InputSnapshotSchema.optional(),
  submit: RecordSubmitSchema.optional(),
  job: RecordJobSchema.optional(),
  outputs: z.array(ImageOutputSchema),
  seedUsed: z.number().nullable(),

  /**
   * Live percent of a run on this Mac. Added to responses, never stored.
   */
  runPercent: z.number().min(0).max(100).optional(),

  /**
   * Runs on this Mac that go first while this one waits. Added to responses, never stored.
   */
  queueAhead: z.number().int().min(0).optional(),

  /**
   * True when the requested seed is kept on regenerate.
   */
  seedLocked: z.boolean().optional(),

  /**
   * Version stack summary, kept in sync under the record lock.
   */
  edits: EditsSummarySchema.optional(),

  /**
   * Margin, growth and feather of the last mask composite, with its debug PNGs.
   */
  maskDebug: MaskDebugSchema.optional(),

  /**
   * Edge decision of the last mask composite for the result details.
   */
  maskComposite: MaskCompositeReportSchema.optional(),

  /**
   * Source record id when this card was saved from one of its versions.
   */
  derivedFrom: z.string().optional(),

  /**
   * Set when a mask run wrote its result into another record's versions.
   */
  attachedTo: AttachedToSchema.optional(),
  origin: ToolOriginSchema.optional(),
  tool: ToolItemMetaSchema.optional(),
  cost: ImageCostSchema,
  error: z.string().optional(),
  errorStatus: z.number().optional(),
})

export type ImageRecord = z.infer<typeof ImageRecordSchema>

/**
 * Statuses an image record still runs in.
 */
export const IMAGE_ACTIVE_STATUSES = ['submitting', 'saving'] as const

/**
 * True when an image record status still runs and cannot be deleted.
 */
export function isImageActiveStatus(status: ImageRecordStatus): boolean {
  return isOneOf(IMAGE_ACTIVE_STATUSES, status)
}

/**
 * True while a record still runs and cannot be deleted.
 */
export function isImageActive(record: ImageRecord): boolean {
  return isImageActiveStatus(record.status)
}

/**
 * True when the record only feeds another record's versions.
 * It never becomes a History card.
 */
export function isAttachedImage(record: ImageRecord): boolean {
  return !isNil(record.attachedTo)
}
