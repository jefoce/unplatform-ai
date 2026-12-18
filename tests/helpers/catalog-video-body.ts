import { isEmpty, isNil, uniq } from 'lodash-es'
import { z } from 'zod'

import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import { VIDEO_QUALITIES, type VideoPreset, type VideoQuality } from '@/core/presets/video/types'
import type { GenerationInput, GeneratorTab } from '@/core/schemas/generation-record'
import type { Dict } from '@/core/utility-types'
import { buildRequestBody } from '@/server/providers/openrouter/body'
import type { ResolvedMedia } from '@/server/providers/types'

import { type VideoCatalogModel, videoOutputParameters } from './catalog-snapshot'

export interface VideoPresetExtras {
  qualities?: VideoQuality[] | null
  defaultQuality?: VideoQuality | null
  audio: {
    canDisable?: boolean | null
  }
}

interface FrameIds {
  start: string | null
  end: string | null
}

interface VideoMediaVariant {
  tab: GeneratorTab
  frames: FrameIds
  references: string[]
}

interface VideoTimingCase {
  duration: number
  audio: boolean
  seed: number | null
  quality: VideoQuality | null
}

interface VideoSeedQualityCase {
  seed: number | null
  quality: VideoQuality | null
}

interface VideoBodyCase extends VideoTimingCase {
  resolution: string
  aspectRatio: string
}

interface VideoBodyKeyParams {
  preset: VideoPreset
  model: VideoCatalogModel
  extras: VideoPresetExtras
}

interface VideoRequestBodyParams {
  preset: VideoPreset
  model: VideoCatalogModel
  extras: VideoPresetExtras
}

const VideoPresetExtrasSchema = z
  .object({
    qualities: z.array(z.enum(VIDEO_QUALITIES)).nullish(),
    defaultQuality: z.enum(VIDEO_QUALITIES).nullish(),
    audio: z
      .object({
        canDisable: z.boolean().nullish(),
      })
      .loose(),
  })
  .loose()

const VIDEO_MEDIA: Dict<ResolvedMedia> = {
  'ref-image': { id: 'ref-image', kind: 'image', url: 'data:image/png;base64,AAAA' },
  'ref-video': { id: 'ref-video', kind: 'video', url: 'https://example.test/ref.mp4' },
  'ref-audio': { id: 'ref-audio', kind: 'audio', url: 'https://example.test/ref.mp3' },
  'frame-start': { id: 'frame-start', kind: 'image', url: 'data:image/png;base64,START' },
  'frame-end': { id: 'frame-end', kind: 'image', url: 'data:image/png;base64,END' },
}

export function readVideoExtras(preset: VideoPreset): VideoPresetExtras {
  const raw: unknown = preset

  return VideoPresetExtrasSchema.parse(raw)
}

export function videoRequestBodyViolations(params: VideoRequestBodyParams): string[] {
  const { preset, model, extras } = params
  const liveKinds = snapshotMediaKinds(model)

  const usedKinds = MEDIA_KINDS.filter((kind) => {
    return preset.references[kind] > 0
  })

  const undeclaredKinds = usedKinds.filter((kind) => {
    return !liveKinds.includes(kind)
  })

  const violations: string[] = []

  if (!isEmpty(undeclaredKinds)) {
    violations.push(
      `reference kinds not declared in input_modalities: ${undeclaredKinds.join(', ')}`,
    )
  }

  const keys = collectVideoBodyKeys({ preset, model, extras })
  const allowed = videoAllowedBodyKeys(model, liveKinds)

  const offending = [...keys]
    .filter((key) => {
      return !allowed.has(key)
    })
    .sort()

  if (!isEmpty(offending)) {
    violations.push(`unexpected request body keys: ${offending.join(', ')}`)
  }

  return violations
}

function snapshotMediaKinds(model: VideoCatalogModel): MediaKind[] {
  const declared = new Set(
    (model.input_modalities ?? []).map((item) => {
      return item.type
    }),
  )

  return MEDIA_KINDS.filter((kind) => {
    return declared.has(kind)
  })
}

function videoMediaVariants(preset: VideoPreset, model: VideoCatalogModel): VideoMediaVariant[] {
  const noFrames: FrameIds = { start: null, end: null }
  const variants: VideoMediaVariant[] = [{ tab: 'references', frames: noFrames, references: [] }]
  const liveKinds = snapshotMediaKinds(model)

  if (!isEmpty(liveKinds)) {
    const references = liveKinds.map((kind) => {
      return `ref-${kind}`
    })

    variants.push({ tab: 'references', frames: noFrames, references })
  }

  if (preset.frames.start || preset.frames.end) {
    variants.push({
      tab: 'frames',
      frames: {
        start: preset.frames.start ? 'frame-start' : null,
        end: preset.frames.end ? 'frame-end' : null,
      },
      references: [],
    })
  }

  return variants
}

function videoSeedQualityCases(
  preset: VideoPreset,
  extras: VideoPresetExtras,
): VideoSeedQualityCase[] {
  const seeds: readonly (number | null)[] = preset.seed ? [null, 42] : [null]
  let qualities: readonly (VideoQuality | null)[] = [null]

  if (!isNil(extras.qualities) && !isEmpty(extras.qualities)) {
    qualities = extras.qualities
  }

  const cases: VideoSeedQualityCase[] = []

  for (const seed of seeds) {
    for (const quality of qualities) {
      cases.push({ seed, quality })
    }
  }

  return cases
}

function videoTimingCases(preset: VideoPreset, extras: VideoPresetExtras): VideoTimingCase[] {
  const audios: readonly boolean[] = extras.audio.canDisable === true ? [true, false] : [true]
  const seedQualities = videoSeedQualityCases(preset, extras)
  const durations = uniq([preset.duration.min, preset.duration.default, preset.duration.max])
  const timing: VideoTimingCase[] = []

  for (const duration of durations) {
    for (const hasAudio of audios) {
      for (const item of seedQualities) {
        timing.push({ duration, audio: hasAudio, seed: item.seed, quality: item.quality })
      }
    }
  }

  return timing
}

function videoBodyCases(preset: VideoPreset, extras: VideoPresetExtras): VideoBodyCase[] {
  const timing = videoTimingCases(preset, extras)
  const cases: VideoBodyCase[] = []

  for (const resolution of preset.resolutions) {
    for (const aspectRatio of preset.aspectRatios) {
      for (const item of timing) {
        cases.push({ resolution, aspectRatio, ...item })
      }
    }
  }

  return cases
}

function collectVideoBodyKeys(params: VideoBodyKeyParams): Set<string> {
  const { preset, model, extras } = params
  const variants = videoMediaVariants(preset, model)
  const cases = videoBodyCases(preset, extras)
  const keys = new Set<string>()

  for (const item of cases) {
    for (const variant of variants) {
      const input: GenerationInput = {
        presetId: preset.id,
        tab: variant.tab,
        prompt: 'a cat',
        audio: item.audio,
        duration: item.duration,
        aspectRatio: item.aspectRatio,
        resolution: item.resolution,
        frames: variant.frames,
        references: variant.references,
        seed: item.seed,
        quality: item.quality,
      }

      const body = buildRequestBody({ preset, input, media: VIDEO_MEDIA })

      for (const key of Object.keys(body)) {
        keys.add(key)
      }
    }
  }

  return keys
}

function videoAllowedBodyKeys(
  model: VideoCatalogModel,
  liveKinds: readonly MediaKind[],
): Set<string> {
  const allowed = new Set<string>(['model', 'prompt'])

  for (const key of Object.keys(videoOutputParameters(model))) {
    allowed.add(key)
  }

  if (!isEmpty(model.supported_frame_images ?? [])) {
    allowed.add('frame_images')
  }

  if (!isEmpty(liveKinds)) {
    allowed.add('input_references')
  }

  return allowed
}
