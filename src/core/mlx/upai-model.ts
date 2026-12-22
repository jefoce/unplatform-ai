import { mapValues, omit } from 'lodash-es'

import type {
  UpaiCapabilities,
  UpaiModel,
  UpaiReferenceCounts,
  UpaiSizeMap,
} from '../protocol/upai'
import type { MlxInstalledModel } from './installed-model'
import type { MlxModelKind } from './mlx-layouts'
import { canMakeLargeImages, modelOptionsOf } from './model-options'

const PROMPT_MAX_CHARS = 4000
const REFERENCE_MAX_BYTES = 50 * 1024 * 1024

/** Width and height per aspect, multiples of 32 near one megapixel. */
const ASPECTS_1K = {
  '1:1': '1024x1024',
  '16:9': '1344x768',
  '9:16': '768x1344',
  '4:3': '1152x864',
  '3:4': '864x1152',
  '3:2': '1216x832',
  '2:3': '832x1216',
} as const

/** 4K is 16 times the pixels of 1K, and takes far more than 16 times as long. */
const IMAGE_SIZES: UpaiSizeMap = {
  '512p': mapValues(ASPECTS_1K, halfSize),
  '1K': { ...ASPECTS_1K },
  '2K': scaledSizes(2),
  '4K': scaledSizes(4),
}

/** Multiples of 64: the first pass of the video pipeline runs at half size. */
const VIDEO_SIZES: UpaiSizeMap = {
  '480p': { '16:9': '832x448', '9:16': '448x832', '1:1': '640x640' },
  '720p': { '16:9': '1280x704', '9:16': '704x1280', '1:1': '960x960' },
  '1080p': { '16:9': '1920x1088', '9:16': '1088x1920', '1:1': '1408x1408' },
}

const VIDEO_FPS = 24
const VIDEO_SECONDS = { min: 2, max: 10, default: 5, step: 1 }

function scaledSizes(factor: number): Record<string, string> {
  return mapValues(ASPECTS_1K, (size) => {
    return size
      .split('x')
      .map((side) => {
        return String(Number(side) * factor)
      })
      .join('x')
  })
}

function imageSizes(base: string): UpaiSizeMap {
  if (canMakeLargeImages(base)) {
    return IMAGE_SIZES
  }

  return omit(IMAGE_SIZES, '4K')
}

function halfSize(size: string): string {
  return size
    .split('x')
    .map((side) => {
      return String(Math.round(Number(side) / 64) * 32)
    })
    .join('x')
}

/** One installed model as the picker's `upai/1` entry. */
export function upaiModelOf(model: MlxInstalledModel): UpaiModel {
  const isVideo = model.kind === 'video'
  let capabilities = imageCapabilities(model.base)

  if (isVideo) {
    capabilities = videoCapabilities()
  }

  const kind = isVideo ? 'video' : 'image'

  return {
    id: model.id,
    name: model.name,
    description: `${model.repoId} on this Mac`,
    kind,
    status: 'ready',
    status_reason: null,
    updated_at: model.installedAt ?? model.addedAt,
    pricing: { per_run_usd: 0 },
    icon: model.icon,
    capabilities,
  }
}

function imageCapabilities(base: string): UpaiCapabilities {
  const options = modelOptionsOf(base)
  const isRequired = options?.needsReference === true
  const required = isRequired ? 1 : 0

  return sharedCapabilities({
    sizes: imageSizes(base),
    references: {
      ...NO_REFERENCES,
      image: { max: options?.referenceMax ?? 0, required },
    },
    resolution: '1K',
    aspectRatio: '1:1',
  })
}

function videoCapabilities(): UpaiCapabilities {
  return {
    ...sharedCapabilities({
      sizes: VIDEO_SIZES,
      references: NO_REFERENCES,
      resolution: '480p',
      aspectRatio: '16:9',
    }),
    frames: { start: true, end: false, start_required: false, end_required: false },
    duration: VIDEO_SECONDS,
    fps: VIDEO_FPS,
    audio_output: true,
  }
}

const NO_REFERENCES: UpaiReferenceCounts = {
  image: { max: 0, required: 0 },
  video: { max: 0, required: 0 },
  audio: { max: 0, required: 0 },
}

interface SharedCapabilitiesParams {
  sizes: UpaiSizeMap
  references: UpaiReferenceCounts
  resolution: string
  aspectRatio: string
}

function sharedCapabilities(params: SharedCapabilitiesParams): UpaiCapabilities {
  const { sizes, references, resolution, aspectRatio } = params
  const [first = {}] = Object.values(sizes)

  return {
    prompt: { required: true, max_chars: PROMPT_MAX_CHARS },
    negative_prompt: false,
    references,
    resolutions: Object.keys(sizes),
    default_resolution: resolution,
    aspect_ratios: Object.keys(first),
    default_aspect_ratio: aspectRatio,
    sizes,
    seed: true,
    reference_limits: {
      image: { max_bytes: REFERENCE_MAX_BYTES, formats: ['png', 'jpeg', 'webp'] },
    },
  }
}

export interface MlxSize {
  width: number
  height: number
}

interface MlxSizeParams {
  kind: MlxModelKind
  base: string
  resolution: string
  aspectRatio: string
}

/** Null for a pair the model did not offer. */
export function mlxSize(params: MlxSizeParams): MlxSize | null {
  const { kind, base, resolution, aspectRatio } = params
  let sizes = imageSizes(base)

  if (kind === 'video') {
    sizes = VIDEO_SIZES
  }

  const [width = 0, height = 0] = (sizes[resolution]?.[aspectRatio] ?? '').split('x').map(Number)

  if (width <= 0 || height <= 0) {
    return null
  }

  return { width, height }
}

/** True for a duration the model declares. */
export function isMlxDuration(seconds: number): boolean {
  return Number.isInteger(seconds) && seconds >= VIDEO_SECONDS.min && seconds <= VIDEO_SECONDS.max
}
