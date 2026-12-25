import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { primaryBinding } from '@/core/presets/common/bindings'
import { localRunFor } from '@/core/presets/common/local-options'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import { renderPromptForApi } from '@/core/prompt-tokens'
import type { MaskWire } from '@/core/protocol/upai'
import type { LocalLora, LocalRun } from '@/core/schemas/local-run'
import type { Dict } from '@/core/utility-types'

import type { ImageGenerateParams, ResolvedMedia, SubmitJobParams } from '../types'

interface UpaiImageUrl {
  url: string
}

interface UpaiFrameImage {
  type: 'image_url'
  image_url: UpaiImageUrl
  frame_type: 'first_frame' | 'last_frame'
}

interface UpaiImageReference {
  type: 'image_url'
  image_url: UpaiImageUrl
}

interface UpaiVideoReference {
  type: 'video_url'
  video_url: UpaiImageUrl
}

interface UpaiAudioReference {
  type: 'audio_url'
  audio_url: UpaiImageUrl
}

export type UpaiReference = UpaiImageReference | UpaiVideoReference | UpaiAudioReference

export interface UpaiToolBody {
  model: string
  prompt: string
  input_references?: UpaiReference[]
  masks?: MaskWire[]
  tool_options?: Record<string, string | number>
}

/** Choices for a model that offers LoRAs or presets. Never sent to another one. */
interface UpaiLocalFields {
  preset?: string
  loras?: readonly LocalLora[]
}

export interface UpaiVideoBody extends UpaiLocalFields {
  model: string
  prompt: string
  duration: number
  resolution: string
  aspect_ratio?: string
  seed?: number
  frame_images?: UpaiFrameImage[]
  input_references?: UpaiReference[]
}

export interface UpaiImageBody extends UpaiLocalFields {
  model: string
  prompt: string
  n?: number
  resolution?: string
  aspect_ratio?: string
  seed?: number
  input_references?: UpaiImageReference[]
  masks?: MaskWire[]
}

function mediaPayload(media: Readonly<Dict<ResolvedMedia>>, id: string): ResolvedMedia {
  const payload = media[id]

  if (isNil(payload)) {
    throw new Error(`Missing media for input ${id}`)
  }

  return payload
}

export function referencePart(media: ResolvedMedia): UpaiReference {
  const url = { url: media.url }

  if (media.kind === 'image') {
    return { type: 'image_url', image_url: url }
  }

  if (media.kind === 'video') {
    return { type: 'video_url', video_url: url }
  }

  return { type: 'audio_url', audio_url: url }
}

function framePart(media: ResolvedMedia, frameType: 'first_frame' | 'last_frame'): UpaiFrameImage {
  return { type: 'image_url', image_url: { url: media.url }, frame_type: frameType }
}

function frameParts(params: SubmitJobParams): UpaiFrameImage[] {
  const { input, preset, media } = params
  const { start, end } = input.frames

  if (!preset.frames.start || isNil(start)) {
    return []
  }

  const frames = [framePart(mediaPayload(media, start), 'first_frame')]

  if (preset.frames.end && !isNil(end)) {
    frames.push(framePart(mediaPayload(media, end), 'last_frame'))
  }

  return frames
}

function referenceParts(params: SubmitJobParams): UpaiReference[] {
  const { input, media } = params

  return input.references.map((id) => {
    return referencePart(mediaPayload(media, id))
  })
}

/**
 * Model prompt for the upai body, empty when the model takes no prompt.
 */
function promptForBody(preset: VideoPreset | ImagePreset, prompt: string): string {
  if (preset.promptMaxChars === 0) {
    return ''
  }

  return renderPromptForApi(prompt.trim(), preset)
}

function localFields(
  preset: VideoPreset | ImagePreset,
  run: LocalRun | null | undefined,
): UpaiLocalFields {
  const chosen = localRunFor(run, preset.local)
  const fields: UpaiLocalFields = {}

  if (!isNil(chosen?.preset)) {
    fields.preset = chosen.preset
  }

  if (!isNil(chosen) && !isEmpty(chosen.loras)) {
    fields.loras = chosen.loras
  }

  return fields
}

/** Same slots and order as the OpenRouter body, minus the fields upai does not take. */
export function buildVideoBody(params: SubmitJobParams): UpaiVideoBody {
  const { input, preset } = params

  const body: UpaiVideoBody = {
    model: primaryBinding(preset).modelId,
    prompt: promptForBody(preset, input.prompt),
    duration: input.duration,
    resolution: input.resolution,
    ...localFields(preset, input.local),
  }

  if (input.aspectRatio !== 'auto') {
    body.aspect_ratio = input.aspectRatio
  }

  if (preset.seed && !isNil(input.seed)) {
    body.seed = input.seed
  }

  if (input.tab === 'frames') {
    const frames = frameParts(params)

    if (!isEmpty(frames)) {
      body.frame_images = frames
    }

    const { audio } = input.frames

    if (preset.frames.audio === true && !isNil(audio)) {
      body.input_references = [referencePart(mediaPayload(params.media, audio))]
    }

    return body
  }

  if (!isEmpty(input.references)) {
    body.input_references = referenceParts(params)
  }

  return body
}

/** Only fields the mapped preset declares, matching the image route rules. */
export function buildImageBody(params: ImageGenerateParams, masks?: MaskWire[]): UpaiImageBody {
  const { preset, input, references } = params

  const body: UpaiImageBody = {
    model: primaryBinding(preset).modelId,
    prompt: promptForBody(preset, input.prompt),
    ...localFields(preset, input.local),
  }

  const aspectRatio = input.aspectRatio === 'auto' ? null : input.aspectRatio

  const candidates: Partial<Record<string, unknown>> = {
    n: input.count,
    resolution: input.resolution,
    aspect_ratio: aspectRatio,
    seed: input.seed,
  }

  for (const field of preset.params) {
    const value = candidates[field]

    if (!isNil(value)) {
      Object.assign(body, { [field]: value })
    }
  }

  if (!isEmpty(references) && preset.params.includes('input_references')) {
    body.input_references = references.map((reference) => {
      return { type: 'image_url', image_url: { url: reference.dataUrl } }
    })
  }

  if (!isNil(masks) && !isEmpty(masks)) {
    body.masks = masks
  }

  return body
}
