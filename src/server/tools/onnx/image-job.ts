import 'server-only'

import type { InferClient } from './infer-client'
import { type ImageResult, ImageResultSchema } from './infer-protocol'

export interface ImageJobParams {
  client: InferClient
  tool: string
  message: Record<string, unknown>
  transfer?: ArrayBuffer[]
  signal?: AbortSignal
  onProgress?: (percent: number) => void
}

/**
 * Sends one whole image job to the child and validates the encoded reply.
 * The child decodes, runs the model and encodes, so no pixels cross back.
 */
export async function requestImageJob(params: ImageJobParams): Promise<ImageResult> {
  const { client, tool, message, transfer, signal, onProgress } = params

  const reply = await client.request({
    message: { ...message, type: 'image-job' },
    transfer,
    signal,
    onProgress,
  })

  const parsed = ImageResultSchema.safeParse(reply)

  if (!parsed.success) {
    throw new Error(`The ${tool} worker returned the wrong reply for an image job`)
  }

  return parsed.data
}
