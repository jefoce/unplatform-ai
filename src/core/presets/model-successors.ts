import { clamp, isNil } from 'lodash-es'

import { isOneOf } from '../guards'
import type { GenerationInput } from '../schemas/generation-record'
import type { ImageGenerationInput } from '../schemas/image-record'
import { DEFAULT_IMAGE_PRESET_ID, findImagePreset, IMAGE_PRESETS } from './image'
import type { ImageOption, ImagePreset } from './image/types'
import { DEFAULT_VIDEO_PRESET_ID, findPreset, minDuration, VIDEO_PRESETS } from './index'
import {
  imageReuseReason,
  type ReuseImageOptions,
  type ReuseReason,
  type ReuseVideoOptions,
  videoReuseReason,
} from './reuse-price'
import type { VideoPreset } from './video/types'

/**
 * Fields a successor lookup follows. Both preset kinds carry them.
 */
export interface SuccessorNode {
  deprecated?: boolean
  replacedBy?: string
}

export interface ReuseImageResult {
  kind: 'image'
  presetId: string
  options: ReuseImageOptions
  changes: string[]
  reason: ReuseReason | null
  priceUsd: number | null
}

export interface ReuseVideoResult {
  kind: 'video'
  presetId: string
  options: ReuseVideoOptions
  changes: string[]
  reason: ReuseReason | null
  priceUsd: number | null
}

export type ReuseModelResult = ReuseImageResult | ReuseVideoResult

interface FollowSuccessorParams {
  startId: string
  find: (id: string) => SuccessorNode | null
  defaultId: string
}

interface PickOptionParams<T extends string> {
  options: readonly ImageOption<T>[] | null
  value: T | null
  fallback: T | null
}

interface ImageResolveParams {
  kind: 'image'
  modelId: string
  options: ReuseImageOptions
}

interface VideoResolveParams {
  kind: 'video'
  modelId: string
  options: ReuseVideoOptions
}

/**
 * Walks replacedBy until a live preset. A loop, a missing target or a
 * deprecated end falls back to the kind default.
 */
export function followSuccessorId(params: FollowSuccessorParams): string {
  const { startId, find, defaultId } = params
  const visited = new Set<string>()
  let current = startId

  while (true) {
    if (visited.has(current)) {
      return defaultId
    }

    visited.add(current)

    const preset = find(current)

    if (isNil(preset)) {
      return defaultId
    }

    if (preset.deprecated !== true) {
      return current
    }

    if (isNil(preset.replacedBy)) {
      return defaultId
    }

    current = preset.replacedBy
  }
}

function pickOption<T extends string>(params: PickOptionParams<T>): T | null {
  const { options, value, fallback } = params

  if (isNil(options)) {
    return null
  }

  if (
    !isNil(value) &&
    options.some((option) => {
      return option.value === value
    })
  ) {
    return value
  }

  return fallback
}

interface NoteChangeParams {
  changes: string[]
  label: string
  next: string | number | null
  previous: string | number | null
}

function noteChange(params: NoteChangeParams): void {
  const { changes, label, next, previous } = params

  if (next === previous) {
    return
  }

  if (isNil(next)) {
    changes.push(`${label} removed`)

    return
  }

  const isMissingPrevious = isNil(previous)
  let previousText = String(previous)

  if (isMissingPrevious) {
    previousText = 'none'
  }

  changes.push(`${label}: ${previousText} is now ${next}`)
}

function resolveImageOptions(
  preset: ImagePreset,
  input: ReuseImageOptions,
): Omit<ReuseImageResult, 'reason' | 'priceUsd'> {
  const changes: string[] = []

  const isAspectListed = isOneOf(preset.aspectRatios, input.aspectRatio)
  const aspectRatio = isAspectListed ? input.aspectRatio : preset.defaultAspectRatio

  if (aspectRatio !== input.aspectRatio) {
    changes.push(`Aspect: ${input.aspectRatio} is now ${aspectRatio}`)
  }

  const resolution = pickOption({
    options: preset.resolutions,
    value: input.resolution,
    fallback: preset.defaultResolution,
  })

  noteChange({ changes, label: 'Resolution', next: resolution, previous: input.resolution })

  const quality = pickOption({
    options: preset.qualities,
    value: input.quality,
    fallback: preset.defaultQuality,
  })

  noteChange({ changes, label: 'Quality', next: quality, previous: input.quality })

  const background = pickOption({
    options: preset.backgrounds,
    value: input.background,
    fallback: preset.defaultBackground,
  })

  noteChange({ changes, label: 'Background', next: background, previous: input.background })

  const complexity = pickOption({
    options: preset.complexities ?? null,
    value: input.complexity,
    fallback: null,
  })

  noteChange({ changes, label: 'Complexity', next: complexity, previous: input.complexity })

  return {
    kind: 'image',
    presetId: preset.id,
    options: { aspectRatio, resolution, quality, background, complexity },
    changes,
  }
}

function resolveVideoOptions(
  preset: VideoPreset,
  input: ReuseVideoOptions,
): Omit<ReuseVideoResult, 'reason' | 'priceUsd'> {
  const changes: string[] = []

  const isAspectListed = isOneOf(preset.aspectRatios, input.aspectRatio)
  const aspectRatio = isAspectListed ? input.aspectRatio : preset.defaultAspectRatio

  if (aspectRatio !== input.aspectRatio) {
    changes.push(`Aspect: ${input.aspectRatio} is now ${aspectRatio}`)
  }

  const isResolutionListed = isOneOf(preset.resolutions, input.resolution)
  const resolution = isResolutionListed ? input.resolution : preset.defaultResolution

  if (resolution !== input.resolution) {
    changes.push(`Resolution: ${input.resolution} is now ${resolution}`)
  }

  const duration = clamp(Math.round(input.duration), minDuration(preset), preset.duration.max)

  if (duration !== input.duration) {
    changes.push(`Duration: ${input.duration}s is now ${duration}s`)
  }

  const hasAudio = preset.audio.supported ? input.audio : false

  if (hasAudio !== input.audio) {
    const audioChange = hasAudio ? 'Audio: off is now on' : 'Audio: on is now off'

    changes.push(audioChange)
  }

  return {
    kind: 'video',
    presetId: preset.id,
    options: { aspectRatio, resolution, duration, audio: hasAudio },
    changes,
  }
}

/**
 * Resolves the model a reuse should load, following replacedBy, and maps the
 * options onto the target preset. Unsupported options fall back to its defaults.
 */
export function resolveReuseModel(params: ImageResolveParams): ReuseImageResult
export function resolveReuseModel(params: VideoResolveParams): ReuseVideoResult

export function resolveReuseModel(
  params: ImageResolveParams | VideoResolveParams,
): ReuseModelResult {
  if (params.kind === 'image') {
    const id = followSuccessorId({
      startId: params.modelId,
      find: findImagePreset,
      defaultId: DEFAULT_IMAGE_PRESET_ID,
    })

    const preset =
      findImagePreset(id) ?? findImagePreset(DEFAULT_IMAGE_PRESET_ID) ?? IMAGE_PRESETS[0]

    const resolved = resolveImageOptions(preset, params.options)

    return {
      ...resolved,
      ...imageReuseReason({
        from: findImagePreset(params.modelId),
        to: preset,
        input: params.options,
        resolved: resolved.options,
      }),
    }
  }

  const id = followSuccessorId({
    startId: params.modelId,
    find: findPreset,
    defaultId: DEFAULT_VIDEO_PRESET_ID,
  })

  const preset = findPreset(id) ?? findPreset(DEFAULT_VIDEO_PRESET_ID) ?? VIDEO_PRESETS[0]

  const resolved = resolveVideoOptions(preset, params.options)

  return {
    ...resolved,
    ...videoReuseReason({
      from: findPreset(params.modelId),
      to: preset,
      input: params.options,
      resolved: resolved.options,
    }),
  }
}

export interface ReuseVideoInputResult {
  result: ReuseVideoResult
  input: GenerationInput
}

export interface ReuseImageInputResult {
  result: ReuseImageResult
  input: ImageGenerationInput
}

function isImageInput(input: GenerationInput | ImageGenerationInput): input is ImageGenerationInput {
  return 'count' in input
}

/**
 * Resolves the model a reuse should load and maps its options back onto the input.
 */
export function reuseInputFor(input: GenerationInput): ReuseVideoInputResult
export function reuseInputFor(input: ImageGenerationInput): ReuseImageInputResult

export function reuseInputFor(
  input: GenerationInput | ImageGenerationInput,
): ReuseVideoInputResult | ReuseImageInputResult {
  if (isImageInput(input)) {
    const result = resolveReuseModel({
      kind: 'image',
      modelId: input.presetId,
      options: {
        aspectRatio: input.aspectRatio,
        resolution: input.resolution,
        quality: input.quality,
        background: input.background,
        complexity: input.complexity ?? null,
      },
    })

    return {
      result,
      input: {
        ...input,
        presetId: result.presetId,
        aspectRatio: result.options.aspectRatio,
        resolution: result.options.resolution,
        quality: result.options.quality,
        background: result.options.background,
        complexity: result.options.complexity,
      },
    }
  }

  const result = resolveReuseModel({
    kind: 'video',
    modelId: input.presetId,
    options: {
      aspectRatio: input.aspectRatio,
      resolution: input.resolution,
      duration: input.duration,
      audio: input.audio,
    },
  })

  return {
    result,
    input: {
      ...input,
      presetId: result.presetId,
      aspectRatio: result.options.aspectRatio,
      resolution: result.options.resolution,
      duration: result.options.duration,
      audio: result.options.audio,
    },
  }
}
