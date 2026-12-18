import type { PixelSize } from '../media/geometry'
import type { MediaKindCounts } from '../media/media-types'
import { outputSize } from '../media/output-size'
import type { AspectChoice, VideoPreset, VideoQuality } from '../presets/video/types'

/**
 * Settings that change a video price.
 */
export interface PriceContext {
  resolution: string
  aspect: AspectChoice
  audio: boolean
  hasVideoInput: boolean
}

export interface VideoQuoteContext extends PriceContext {
  kind: 'video'
  outputSize: PixelSize | null
  quality: VideoQuality | null
  duration: number
  referenceImages: number
  frameImages: number
  referenceSeconds: number
  promptChars: number
  references: MediaKindCounts
}

export interface VideoPriceInput {
  resolution: string
  aspect: string
  quality: VideoQuality | null
  audio: boolean
  duration: number
  promptChars: number
  references: MediaKindCounts
  frameImages: number
  referenceSeconds: number
}

interface VideoPriceContextParams {
  preset: VideoPreset
  input: VideoPriceInput
}

function effectiveAudio(preset: VideoPreset, isRequested: boolean): boolean {
  if (!preset.audio.supported) {
    return false
  }

  if (preset.audio.canDisable) {
    return isRequested !== false
  }

  return true
}

function resolvedAspect(preset: VideoPreset, aspect: string): string {
  if (aspect !== 'auto') {
    return aspect
  }

  return preset.defaultAspectRatio
}

/**
 * Builds the one context every video pricing caller reads.
 */
export function videoQuoteContext(params: VideoPriceContextParams): VideoQuoteContext {
  const { preset, input } = params
  const aspect = resolvedAspect(preset, input.aspect)
  const size = outputSize({ preset, resolution: input.resolution, aspect })

  return {
    kind: 'video',
    resolution: input.resolution,
    outputSize: size,
    aspect: input.aspect,
    quality: input.quality ?? preset.defaultQuality ?? null,
    audio: effectiveAudio(preset, input.audio),
    duration: input.duration,
    referenceImages: input.references.image,
    frameImages: input.frameImages,
    referenceSeconds: input.referenceSeconds,
    hasVideoInput: input.references.video > 0 || input.referenceSeconds > 0,
    promptChars: input.promptChars,
    references: input.references,
  }
}
