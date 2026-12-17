import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { MATTING_ALPHA_THRESHOLD, MATTING_DYNAMIC_SIDE_PX } from '@/core/constants'
import type { MattingFit, MattingKernel } from '@/core/models/model-constants'

import { requestImageJob } from '../onnx/image-job'
import type { InferClient } from '../onnx/infer-client'
import type { MattingImageJob, MattingImageJobReply, MattingModelInfo } from './types'

const MetaReplySchema = z.object({
  type: z.literal('meta'),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  epUsed: z.string(),
})

interface MattingSessionState {
  width: number | null
  height: number | null
  epUsed: string | null
}

export interface MattingInfoParams {
  client: InferClient
  modelPath: string
  state: MattingSessionState
  fit: MattingFit
  kernel: MattingKernel
}

export async function fetchMattingModelInfo(params: MattingInfoParams): Promise<MattingModelInfo> {
  const { client, modelPath, state, fit, kernel } = params

  if (isNil(state.width) || isNil(state.height)) {
    const reply = await client.request({
      message: { type: 'describe', modelPath, fallbackSide: MATTING_DYNAMIC_SIDE_PX },
    })

    const parsed = MetaReplySchema.safeParse(reply)

    if (!parsed.success) {
      throw new Error('The matting worker returned the wrong reply for model info')
    }

    state.width = parsed.data.width
    state.height = parsed.data.height
    state.epUsed = parsed.data.epUsed
  }

  if (isNil(state.width) || isNil(state.height) || isNil(state.epUsed)) {
    throw new Error('The matting worker returned no model info')
  }

  return { width: state.width, height: state.height, epUsed: state.epUsed, fit, kernel }
}

export interface SendMattingImageJobParams {
  client: InferClient
  modelPath: string
  job: MattingImageJob
}

export async function sendMattingImageJob(
  params: SendMattingImageJobParams,
): Promise<MattingImageJobReply> {
  const { client, modelPath, job } = params

  const reply = await requestImageJob({
    client,
    tool: 'matting',
    signal: job.signal,
    message: {
      modelPath,
      sourcePath: job.source,
      model: job.model,
      edge: job.edge,
      alphaThreshold: MATTING_ALPHA_THRESHOLD,
      maxImagePixels: job.maxImagePixels,
    },
  })

  if (isNil(reply.mask)) {
    throw new Error('The matting worker returned no mask for an image job')
  }

  return {
    data: reply.data,
    mask: reply.mask,
    width: reply.width,
    height: reply.height,
    epUsed: reply.epUsed,
  }
}
