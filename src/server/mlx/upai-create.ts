import 'server-only'

import type { IncomingMessage, ServerResponse } from 'node:http'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { SEED_MAX } from '@/core/constants'
import { modelPresetOf } from '@/core/mlx/model-options'
import { type MlxVariant, variantSettings, variantSize } from '@/core/mlx/model-variant'
import { isMlxDuration } from '@/core/mlx/sizes'
import type { UpaiJobKind } from '@/core/protocol/upai'

import { requireVariant } from './installed-models'
import { createMlxJob, JOB_ROUTES } from './jobs'
import { API, invalid, parseJson, readBody, RouteError, sendJson } from './upai-http'
import { referenceFile } from './upai-uploads'

/** Inline references arrive as data URLs, so the JSON body can be large. */
const MAX_BODY_BYTES = 256 * 1024 * 1024

const ImageUrlSchema = z.object({ url: z.string().min(1) })

const ReferenceSchema = z.object({ type: z.literal('image_url'), image_url: ImageUrlSchema })

const SharedJobBodySchema = z.object({
  model: z.string().min(1),
  prompt: z.string().trim().min(1).max(4000),
  resolution: z.string(),
  aspect_ratio: z.string(),
  seed: z.number().int().min(0).max(SEED_MAX).nullish(),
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
  // A start image only. The app offers no other frame.
  frame_images: z.array(ReferenceSchema).max(1).default([]),
})

export async function createImageJob(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const body = await parseBody(request, ImageJobBodySchema)
  const variant = await variantFor(body.model, 'image')

  assertReferenceCount(variant.model.base, body.input_references.length)

  const images = await Promise.all(
    body.input_references.map((reference) => {
      return referenceFile(reference.image_url.url)
    }),
  )

  startJob({ response, variant, body, kind: 'image', seconds: null, images })
}

export async function createVideoJob(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const body = await parseBody(request, VideoJobBodySchema)
  const variant = await variantFor(body.model, 'video')

  if (!isMlxDuration(body.duration)) {
    throw invalid('Duration is not supported')
  }

  const images = await Promise.all(
    body.frame_images.map((frame) => {
      return referenceFile(frame.image_url.url)
    }),
  )

  startJob({ response, variant, body, kind: 'video', seconds: body.duration, images })
}

async function parseBody<T>(request: IncomingMessage, schema: z.ZodType<T>): Promise<T> {
  const text = (await readBody(request, MAX_BODY_BYTES)).toString('utf8')
  const parsed = schema.safeParse(parseJson(text))

  if (!parsed.success) {
    throw invalid(parsed.error.issues[0]?.message ?? 'Invalid request')
  }

  return parsed.data
}

async function variantFor(id: string, kind: UpaiJobKind): Promise<MlxVariant> {
  const variant = await requireVariant(id).catch(() => {
    return null
  })

  if (isNil(variant) || variant.model.kind !== kind) {
    throw new RouteError({
      status: 404,
      code: 'model_not_found',
      message: 'The model is not installed',
    })
  }

  return variant
}

interface StartJobParams {
  response: ServerResponse
  variant: MlxVariant
  body: z.infer<typeof SharedJobBodySchema>
  kind: UpaiJobKind
  seconds: number | null
  images: readonly string[]
}

function startJob(params: StartJobParams): void {
  const { response, variant, body, kind, seconds, images } = params
  const { resolution, aspect_ratio: aspectRatio } = body
  const size = variantSize({ variant, resolution, aspectRatio })

  if (isNil(size)) {
    throw invalid('Size is not supported')
  }

  const job = createMlxJob({
    model: body.model,
    modelId: variant.model.id,
    kind,
    prompt: body.prompt,
    ...size,
    ...variantSettings(variant),
    seed: body.seed ?? null,
    seconds,
    images,
  })

  const created = {
    id: job.id,
    status: 'pending',
    polling_url: `${API}/${JOB_ROUTES[kind]}/${job.id}`,
  }

  sendJson({ response, status: 202, data: created })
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
