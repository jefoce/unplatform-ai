import { isNil, omit } from 'lodash-es'
import { z } from 'zod'

import {
  HISTORY_BATCH_MAX,
  HISTORY_MAX_PAGE_SIZE,
  HISTORY_PAGE_SIZE,
  IMAGE_REFERENCE_MAX,
  MASK_LIMIT,
  MAX_PROVIDER_B64_CHARS,
} from '../constants'
import type { ImagePreset } from '../presets/image/types'
import { renderPromptForApi } from '../prompt-tokens'
import {
  type ImageGenerationInput,
  ImageInputSchema,
  type ImageRecord,
  knownImageInput,
} from '../schemas/image-record'

export const MaskPngDataUrlSchema = z
  .string()
  .startsWith('data:image/png;base64,')
  .max(MAX_PROVIDER_B64_CHARS)

export const ImageListQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(HISTORY_MAX_PAGE_SIZE).catch(HISTORY_PAGE_SIZE),
  favorite: z.enum(['1', 'true']).optional(),
  q: z.string().optional(),
  presetId: z.string().optional(),
  ids: z.string().optional(),
  active: z.enum(['1', 'true']).optional(),
})

export type ImageListQuery = z.infer<typeof ImageListQuerySchema>

export interface ImageListResult {
  items: ImageRecord[]
  nextCursor: string | null
  activeCount: number

  /** How many of them run or wait on this Mac. */
  localActiveCount?: number
}

/** Per-output PATCH body. */
export const ImageFavoriteSchema = z.object({ favorite: z.boolean() })
export type ImageFavoriteBody = z.infer<typeof ImageFavoriteSchema>

/** One output addressed by its record, so the server never scans every record. */
export const ImageOutputRefSchema = z.object({
  recordId: z.uuid(),
  outputId: z.uuid().nullable(),
})

export type ImageOutputRef = z.infer<typeof ImageOutputRefSchema>

export const ImageBatchSchema = z.object({
  action: z.enum(['favorite', 'delete']),
  outputs: z.array(ImageOutputRefSchema).min(1).max(HISTORY_BATCH_MAX),
  favorite: z.boolean().optional(),
})

export type ImageBatchBody = z.infer<typeof ImageBatchSchema>

export const ImageSubmitSchema = ImageInputSchema.omit({ maskFrame: true })
  .extend({
    prompt: z.string(),
    references: z.array(z.uuid()).max(IMAGE_REFERENCE_MAX),
    maskPrimaryImageId: z.uuid().nullable().optional(),
    maskRefIds: z.array(z.uuid()).max(IMAGE_REFERENCE_MAX).optional(),
    masks: z.array(MaskPngDataUrlSchema).max(MASK_LIMIT).optional(),
  })
  .strict()

export type ImageSubmitBody = z.infer<typeof ImageSubmitSchema>

export const ImageEstimateSchema = ImageSubmitSchema.omit({
  prompt: true,
  seed: true,
  complexity: true,
  masks: true,
  maskSourceRecordId: true,
})
  .extend({ promptChars: z.number().int().min(0) })
  // The estimate stays tolerant: only the submit boundary rejects extra fields.
  .strip()

export type ImageEstimateBody = z.infer<typeof ImageEstimateSchema>

/**
 * Estimate request body: every billed input field, the prompt as a length.
 * Mask refs and regions ride along so the estimate counts the images sent.
 */
export function imageEstimateBody(
  input: ImageGenerationInput,
  preset: ImagePreset | null,
): ImageEstimateBody {
  const safeInput = knownImageInput(input)
  const prompt = safeInput.prompt.trim()
  let promptChars = prompt.length

  if (!isNil(preset)) {
    promptChars = renderPromptForApi(prompt, preset).length
  }

  return {
    ...omit(safeInput, ['prompt', 'seed', 'complexity', 'masks', 'maskSourceRecordId']),
    promptChars,
  }
}
