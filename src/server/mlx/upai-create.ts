import 'server-only'

import type { IncomingMessage, ServerResponse } from 'node:http'

import { compact, isNil } from 'lodash-es'
import { z } from 'zod'

import { SEED_MAX } from '@/core/constants'
import { messageOf } from '@/core/errors'
import type { MlxInstalledModel } from '@/core/mlx/installed-model'
import { modelPresetOf } from '@/core/mlx/model-options'
import { type MlxRunChoice, modelSize, runChoiceOf, runSettingsOf } from '@/core/mlx/model-variant'
import { isMlxDuration } from '@/core/mlx/sizes'
import type { MlxVideoSpec } from '@/core/mlx/video-specs'
import type { UpaiJobKind } from '@/core/protocol/upai'
import { LOCAL_LORAS_MAX, LocalLoraSchema } from '@/core/schemas/local-run'

import { listInstalledModels, requireInstalledModel } from './installed-models'
import { createMlxJob, JOB_ROUTES } from './jobs'
import { API, invalid, parseJson, readBody, RouteError, sendJson } from './upai-http'
import { referenceFile, uploadedFile } from './upai-uploads'

/** Inline references arrive as data URLs, so the JSON body can be large. */
const MAX_BODY_BYTES = 256 * 1024 * 1024

const ImageUrlSchema = z.object({ url: z.string().min(1) })

const ReferenceSchema = z.object({ type: z.literal('image_url'), image_url: ImageUrlSchema })

/** A frame of a video says which end it is. Without that it is the start. */
const FrameSchema = ReferenceSchema.extend({
  frame_type: z.enum(['first_frame', 'last_frame']).default('first_frame'),
})

const AudioUrlSchema = z.object({ url: z.string().min(1) })
const AudioTrackSchema = z.object({ type: z.literal('audio_url'), audio_url: AudioUrlSchema })

const SharedJobBodySchema = z.object({
  model: z.string().min(1),
  prompt: z.string().trim().min(1).max(4000),
  resolution: z.string(),
  aspect_ratio: z.string(),
  seed: z.number().int().min(0).max(SEED_MAX).nullish(),
  preset: z.string().max(40).nullish(),
  loras: z.array(LocalLoraSchema).max(LOCAL_LORAS_MAX).default([]),
})

const ImageJobBodySchema = SharedJobBodySchema.extend({
  n: z.literal(1).optional(),
  resolution: z.string().default('1K'),
  aspect_ratio: z.string().default('1:1'),
  input_references: z.array(ReferenceSchema).default([]),
})

const VideoJobBodySchema = SharedJobBodySchema.extend({
  duration: z.number(),
  resolution: z.string().default('480p'),
  aspect_ratio: z.string().default('16:9'),
  frame_images: z.array(FrameSchema).max(2).default([]),
  input_references: z.array(AudioTrackSchema).max(1).default([]),
})

export async function createImageJob(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const body = await parseBody(request, ImageJobBodySchema)
  const model = await modelFor(body.model, 'image')

  assertReferenceCount(model.base, body.input_references.length)

  const images = await Promise.all(
    body.input_references.map((reference) => {
      return referenceFile(reference.image_url.url)
    }),
  )

  await startJob({
    response,
    model,
    body,
    kind: 'image',
    seconds: null,
    images,
    endImage: null,
    audio: null,
  })
}

export async function createVideoJob(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const body = await parseBody(request, VideoJobBodySchema)
  const model = await modelFor(body.model, 'video')

  const video = modelPresetOf(model.base)?.video

  if (isNil(video) || !isMlxDuration(video, body.duration)) {
    throw invalid('Duration is not supported')
  }

  const frameFile = async (type: 'first_frame' | 'last_frame'): Promise<string | null> => {
    const frame = body.frame_images.find((item) => {
      return item.frame_type === type
    })

    if (isNil(frame)) {
      return null
    }

    return referenceFile(frame.image_url.url)
  }

  const [start, endImage] = [await frameFile('first_frame'), await frameFile('last_frame')]
  const images = compact([start])

  if (!isNil(endImage) && !video.hasEndFrame) {
    throw invalid('This model takes no end frame')
  }

  const audio = await trackFile(body, video)
  const inputs = { images, endImage, audio }

  await startJob({ response, model, body, kind: 'video', seconds: body.duration, ...inputs })
}

async function trackFile(
  body: z.infer<typeof VideoJobBodySchema>,
  video: MlxVideoSpec,
): Promise<string | null> {
  const [track] = body.input_references

  if (isNil(track)) {
    return null
  }

  if (!video.hasAudioTrack) {
    throw invalid('This model takes no audio track')
  }

  return uploadedFile(track.audio_url.url)
}

async function parseBody<T>(request: IncomingMessage, schema: z.ZodType<T>): Promise<T> {
  const text = (await readBody(request, MAX_BODY_BYTES)).toString('utf8')
  const parsed = schema.safeParse(parseJson(text))

  if (!parsed.success) {
    throw invalid(parsed.error.issues[0]?.message ?? 'Invalid request')
  }

  return parsed.data
}

async function modelFor(id: string, kind: UpaiJobKind): Promise<MlxInstalledModel> {
  const model = await requireInstalledModel(id).catch(() => {
    return null
  })

  if (isNil(model) || model.kind !== kind || !isNil(model.lora)) {
    throw new RouteError({
      status: 404,
      code: 'model_not_found',
      message: 'The model is not installed',
    })
  }

  return model
}

interface StartJobParams {
  response: ServerResponse
  model: MlxInstalledModel
  body: z.infer<typeof SharedJobBodySchema>
  kind: UpaiJobKind
  seconds: number | null
  images: readonly string[]
  endImage: string | null
  audio: string | null
}

async function startJob(params: StartJobParams): Promise<void> {
  const { response, model, body, kind, seconds, images, endImage, audio } = params
  const { resolution, aspect_ratio: aspectRatio } = body
  const size = modelSize({ model, resolution, aspectRatio })

  if (isNil(size)) {
    throw invalid('Size is not supported')
  }

  const choice = await choiceFor(model, body)

  const job = createMlxJob({
    model: model.id,
    choice,
    kind,
    prompt: body.prompt,
    ...size,
    settings: runSettingsOf(model, choice),
    seed: body.seed ?? null,
    seconds,
    images,
    endImage,
    audio,
  })

  const created = {
    id: job.id,
    status: 'pending',
    polling_url: `${API}/${JOB_ROUTES[kind]}/${job.id}`,
  }

  sendJson({ response, status: 202, data: created })
}

async function choiceFor(
  model: MlxInstalledModel,
  body: z.infer<typeof SharedJobBodySchema>,
): Promise<MlxRunChoice> {
  const installed = await listInstalledModels()
  const run = { preset: body.preset ?? null, loras: body.loras }

  try {
    return runChoiceOf(model, { run, installed })
  } catch (error) {
    throw invalid(messageOf(error, 'The preset or a LoRA is missing'))
  }
}

function assertReferenceCount(base: string, count: number): void {
  const options = modelPresetOf(base)

  if (isNil(options) || count > options.referenceMax) {
    throw invalid('Too many reference images')
  }

  if (options.needsReference && count === 0) {
    throw invalid('This model needs a reference image')
  }
}
