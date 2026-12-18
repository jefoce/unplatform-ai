import { primaryBinding } from '@/core/presets/common/bindings'
import type { VideoPreset, VideoQuality } from '@/core/presets/video/types'
import { quote } from '@/core/pricing/quote'
import { type VideoQuoteContext, videoQuoteContext } from '@/core/pricing/video-context'

export interface TestVideoContextParams {
  preset: VideoPreset
  resolution?: string
  aspect?: string
  quality?: VideoQuality | null
  audio?: boolean
  duration?: number
  referenceSeconds?: number
  hasVideoInput?: boolean
}

export function testVideoTotal(params: TestVideoContextParams): number | null {
  const ctx = testVideoContext(params)
  const result = quote({ preset: params.preset, binding: primaryBinding(params.preset), ctx })

  return result?.total ?? null
}

export function testVideoContext(params: TestVideoContextParams): VideoQuoteContext {
  const { preset } = params
  const resolution = params.resolution ?? preset.defaultResolution
  const aspect = params.aspect ?? preset.defaultAspectRatio
  const quality = params.quality ?? null
  const isAudio = params.audio ?? true
  const duration = params.duration ?? preset.duration.default
  const referenceSeconds = params.referenceSeconds ?? 0
  let videoReferences = 0

  if (params.hasVideoInput === true || referenceSeconds > 0) {
    videoReferences = 1
  }

  return videoQuoteContext({
    preset,
    input: {
      resolution,
      aspect,
      quality,
      audio: isAudio,
      duration,
      promptChars: 0,
      references: { image: 0, video: videoReferences, audio: 0 },
      frameImages: 0,
      referenceSeconds,
    },
  })
}
