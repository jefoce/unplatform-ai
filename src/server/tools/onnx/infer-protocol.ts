import 'server-only'

import { z } from 'zod'

const INFER_DTYPES = ['u8', 'f32'] as const

type InferDtype = (typeof INFER_DTYPES)[number]

export const InferResultSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  channels: z.number().int().positive(),
  dtype: z.enum(INFER_DTYPES),
  data: z.instanceof(ArrayBuffer),
  epUsed: z.string().optional(),
})

export const RawReplySchema = z
  .object({
    id: z.number(),
    type: z.string(),
  })
  .loose()

export type InferReply = z.infer<typeof RawReplySchema>

export const DepthScratchResultSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  min: z.number(),
  max: z.number(),
})

export type DepthScratchResult = z.infer<typeof DepthScratchResultSchema>

export const DepthImageResultSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  data: z.instanceof(ArrayBuffer),
  epUsed: z.string().optional(),
})

export type DepthImageResult = z.infer<typeof DepthImageResultSchema>

export const ImageResultSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  ext: z.string(),
  hasAlpha: z.boolean(),
  data: z.instanceof(ArrayBuffer),
  mask: z.instanceof(ArrayBuffer).optional(),
  epUsed: z.string().optional(),
  isNoFaces: z.boolean().optional(),
  isGray: z.boolean().optional(),
})

export type ImageResult = z.infer<typeof ImageResultSchema>

export interface InferInput {
  kind: string
  width: number
  height: number
  data: Uint8Array
  mask?: Uint8Array
  data2?: Uint8Array
  size?: number
  multipleOf?: number
  resample?: number
  mean?: readonly number[]
  std?: readonly number[]
  scale?: number
  timestep?: number
}

export interface InferOutput {
  width: number
  height: number
  channels: number
  dtype: InferDtype
  data: ArrayBuffer
  epUsed?: string
}

export interface InferRequest {
  message: Record<string, unknown>
  transfer?: ArrayBuffer[]
  signal?: AbortSignal
  onProgress?: (percent: number) => void
}

/**
 * Error reply from an engine worker. `code` stays for callers that retry on a
 * specific worker message, such as a missing cached tensor.
 */
export class EngineReplyError extends Error {
  readonly code: string | null

  constructor(message: string, code: string | null) {
    super(message)

    this.name = 'EngineReplyError'
    this.code = code
  }
}
