import 'server-only'

import { z } from 'zod'

import { GREEN_SCREEN_ALPHA_MIN, GREEN_SCREEN_RGB, MATTING_ALPHA_THRESHOLD } from '@/core/constants'
import type { MattingNormalization } from '@/core/models/model-constants'
import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'

import type { InferClient } from '../onnx/infer-client'
import type { RunGreenBatchParams } from './types'

const GreenBatchReplySchema = z.object({
  type: z.literal('maskBatch'),
  epUsed: z.string(),
  frames: z.array(z.instanceof(ArrayBuffer)),
})

interface SendGreenBatchParams {
  client: InferClient
  modelPath: string
  normalization: MattingNormalization
  params: RunGreenBatchParams
}

interface FrameEntry {
  width: number
  height: number
  channels: number
  data: ArrayBuffer
}

export function frameEntryOf(input: PixelBuffer): FrameEntry {
  const { data } = input
  const buffer = data.buffer

  // Advanced IPC copies the buffer on send, so a whole view needs no local copy.
  if (
    buffer instanceof ArrayBuffer &&
    data.byteOffset === 0 &&
    data.byteLength === buffer.byteLength
  ) {
    return {
      width: input.width,
      height: input.height,
      channels: input.channels,
      data: buffer,
    }
  }

  return {
    width: input.width,
    height: input.height,
    channels: input.channels,
    data: new Uint8Array(data).buffer,
  }
}

/**
 * Sends a batch for the matting worker to composite over the green screen.
 * The worker returns opaque rgb frames instead of masks.
 */
export async function sendGreenBatch(params: SendGreenBatchParams): Promise<Buffer[]> {
  const { client, modelPath, normalization, params: green } = params
  const frames = green.inputs.map(frameEntryOf)
  const originals = green.originals.map(frameEntryOf)

  const transfer = [...frames, ...originals].map((frame) => {
    return frame.data
  })

  const [red, greenValue, blue] = GREEN_SCREEN_RGB

  const reply = await client.request({
    message: {
      type: 'maskBatch',
      modelPath,
      normalization,
      frames,
      originals,
      contents: green.contents,
      composite: {
        edge: green.edge,
        kernel: green.model.kernel,
        green: [red, greenValue, blue],
        alphaMin: GREEN_SCREEN_ALPHA_MIN,
        hardThreshold: MATTING_ALPHA_THRESHOLD,
      },
    },
    transfer,
    signal: green.signal,
  })

  const parsed = GreenBatchReplySchema.safeParse(reply)

  if (!parsed.success) {
    throw new Error('The matting worker returned the wrong reply for a green batch')
  }

  return parsed.data.frames.map((frame) => {
    return Buffer.from(frame)
  })
}
