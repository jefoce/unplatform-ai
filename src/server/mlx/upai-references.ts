import 'server-only'

import { countBy, isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { referenceSpecOf } from '@/core/mlx/add-ons'
import type { MlxInstalledModel } from '@/core/mlx/installed-model'
import { lorasFor } from '@/core/mlx/upai-model'
import type { MlxVideoSpec } from '@/core/mlx/video-specs'

import { listInstalledModels } from './installed-models'
import type { MlxReference } from './run-message'
import { invalid } from './upai-http'
import { referenceFile, uploadedFile } from './upai-uploads'

const ImageUrlSchema = z.object({ url: z.string().min(1) })

export const ReferenceSchema = z.object({
  type: z.literal('image_url'),
  image_url: ImageUrlSchema,
})

const AudioUrlSchema = z.object({ url: z.string().min(1) })
const AudioTrackSchema = z.object({ type: z.literal('audio_url'), audio_url: AudioUrlSchema })
const VideoUrlSchema = z.object({ url: z.string().min(1) })
const VideoSourceSchema = z.object({ type: z.literal('video_url'), video_url: VideoUrlSchema })

export const AnyReferenceSchema = z.discriminatedUnion('type', [
  ReferenceSchema,
  VideoSourceSchema,
  AudioTrackSchema,
])

type AnyReference = z.infer<typeof AnyReferenceSchema>

interface ReferenceBody {
  input_references: readonly AnyReference[]
  frame_images: readonly unknown[]
}

interface SplitReferences {
  track: z.infer<typeof AudioTrackSchema> | null
  references: readonly AnyReference[]
}

/** A sound alone, or beside a frame, is the track of the clip. With pictures it is a reference. */
export function splitReferences(body: ReferenceBody): SplitReferences {
  const { input_references: references, frame_images: frames } = body
  const [first] = references
  const isAlone = references.length === 1 && first?.type === 'audio_url'

  if (isAlone) {
    return { track: first, references: [] }
  }

  if (!isEmpty(references) && !isEmpty(frames)) {
    throw invalid('Use frames or references, not both')
  }

  return { track: null, references }
}

export async function videoReferenceOf(reference: AnyReference): Promise<MlxReference> {
  if (reference.type === 'image_url') {
    return { kind: 'image', path: await referenceFile(reference.image_url.url) }
  }

  if (reference.type === 'video_url') {
    return { kind: 'video', path: await uploadedFile(reference.video_url.url) }
  }

  return { kind: 'audio', path: await uploadedFile(reference.audio_url.url) }
}

export async function assertVideoReferences(
  model: MlxInstalledModel,
  references: readonly AnyReference[],
): Promise<void> {
  if (isEmpty(references)) {
    return
  }

  const installed = await listInstalledModels()
  const spec = referenceSpecOf(model, lorasFor(model, installed))

  if (isNil(spec)) {
    throw invalid('This model needs an add-on for references. Add one in Settings, MLX engine.')
  }

  const counts = countBy(references, 'type')

  const isTooMany = [
    (counts.image_url ?? 0) > spec.counts.image.max,
    (counts.video_url ?? 0) > spec.counts.video.max,
    (counts.audio_url ?? 0) > spec.counts.audio.max,
    references.length > spec.total,
  ].some(Boolean)

  if (isTooMany) {
    throw invalid(`Too many references. This model takes ${spec.total} files in all.`)
  }
}

export async function trackFile(
  track: z.infer<typeof AudioTrackSchema> | null,
  video: MlxVideoSpec,
): Promise<string | null> {
  if (isNil(track)) {
    return null
  }

  if (!video.hasAudioTrack) {
    throw invalid('This model takes no audio track')
  }

  return uploadedFile(track.audio_url.url)
}
