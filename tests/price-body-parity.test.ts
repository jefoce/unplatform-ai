import { describe, expect, it } from 'vitest'

import { imageEstimateBody } from '@/core/api/image'
import { maskInputImageCount } from '@/core/mask/input-images'
import { VIDEO_PRESETS } from '@/core/presets'
import { primaryBinding } from '@/core/presets/common/bindings'
import { IMAGE_PRESETS } from '@/core/presets/image'
import type { ImagePreset, ImageQuality } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import { type ImagePriceInput, imageQuoteContext, quote } from '@/core/pricing/quote'
import { type VideoQuoteContext, videoQuoteContext } from '@/core/pricing/video-context'
import type { GenerationInput } from '@/core/schemas/generation-record'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { buildRequestBody } from '@/server/providers/openrouter/body'
import { buildImageBody } from '@/server/providers/openrouter/images'
import type { ImageReferencePayload } from '@/server/providers/types'

const REFERENCE: ImageReferencePayload = {
  id: 'reference-1',
  dataUrl: 'data:image/png;base64,AAAA',
}

interface ImageCase {
  preset: ImagePreset
  input: ImageGenerationInput
  references: readonly ImageReferencePayload[]
}

function submitInput(preset: ImagePreset, references: readonly ImageReferencePayload[]) {
  const prompt = references.length > 0 ? 'A cat beside @Image 1' : 'A cat'

  return {
    presetId: preset.id,
    prompt,
    count: Math.min(2, preset.maxN),
    aspectRatio: preset.defaultAspectRatio,
    resolution: preset.defaultResolution,
    quality: preset.defaultQuality,
    background: preset.defaultBackground,
    references: references.map((reference) => {
      return reference.id
    }),
    seed: null,
  } satisfies ImageGenerationInput
}

function cases(): ImageCase[] {
  return IMAGE_PRESETS.map((preset) => {
    const hasReferences = preset.params.includes('input_references')
    const references = hasReferences ? [REFERENCE] : []

    return { preset, input: submitInput(preset, references), references }
  })
}

/**
 * Price input the estimate route builds from the submitted draft.
 */
function estimateInput(entry: ImageCase): ImagePriceInput {
  const { preset, input } = entry
  const estimate = imageEstimateBody(input, preset)

  return {
    count: estimate.count,
    aspectRatio: estimate.aspectRatio,
    resolution: estimate.resolution,
    quality: estimate.quality,
    background: estimate.background,
    references: [],
    inputImages: maskInputImageCount({ preset, input }),
    promptChars: estimate.promptChars,
  }
}

/**
 * Price input read back from the exact request body the provider receives.
 */
function bodyInput(preset: ImagePreset, body: ReturnType<typeof buildImageBody>): ImagePriceInput {
  return {
    count: body.n ?? 1,
    aspectRatio: body.aspect_ratio ?? preset.defaultAspectRatio,
    resolution: body.resolution ?? preset.defaultResolution,
    quality: (body.quality ?? preset.defaultQuality) as ImageQuality | null,
    background: body.background ?? preset.defaultBackground,
    references: [],
    inputImages: body.input_references?.length ?? 0,
    promptChars: body.prompt.length,
  }
}

function total(preset: ImagePreset, input: ImagePriceInput): number | null {
  const result = quote({
    preset,
    binding: primaryBinding(preset),
    ctx: imageQuoteContext(preset, input),
  })

  return result?.total ?? null
}

describe('image estimate matches the exact request body price', () => {
  for (const entry of cases()) {
    const { preset } = entry

    it(`${preset.id} prices the body the same as the estimate`, () => {
      const body = buildImageBody({
        preset,
        input: entry.input,
        references: entry.references,
      })

      expect(total(preset, bodyInput(preset, body))).toBe(total(preset, estimateInput(entry)))
    })
  }
})

function videoInput(preset: VideoPreset): GenerationInput {
  const aspect = preset.defaultAspectRatio === 'auto' ? '16:9' : preset.defaultAspectRatio

  return {
    presetId: preset.id,
    tab: 'frames',
    prompt: 'A cat',
    audio: preset.audio.default,
    duration: preset.duration.default,
    aspectRatio: aspect,
    resolution: preset.defaultResolution,
    quality: null,
    frames: { start: null, end: null },
    references: [],
    seed: null,
  }
}

function valueOr<T>(override: T | null | undefined, fallback: T): T {
  return override ?? fallback
}

function videoContext(
  preset: VideoPreset,
  input: GenerationInput,
  body?: ReturnType<typeof buildRequestBody>,
): VideoQuoteContext {
  return videoQuoteContext({
    preset,
    input: {
      resolution: valueOr(body?.resolution, input.resolution),
      aspect: valueOr(body?.aspect_ratio, input.aspectRatio),
      quality: valueOr(body?.quality, input.quality),
      audio: valueOr(body?.generate_audio, input.audio),
      duration: valueOr(body?.duration, input.duration),
      promptChars: input.prompt.length,
      references: { image: 0, video: 0, audio: 0 },
      frameImages: 0,
      referenceSeconds: 0,
    },
  })
}

function videoTotal(preset: VideoPreset, ctx: VideoQuoteContext): number | null {
  const result = quote({
    preset,
    binding: primaryBinding(preset),
    ctx,
  })

  return result?.total ?? null
}

describe('video estimate matches the exact request body price', () => {
  for (const preset of VIDEO_PRESETS) {
    it(`${preset.id} prices the body the same as the estimate`, () => {
      const input = videoInput(preset)
      const body = buildRequestBody({ input, preset, media: {} })

      expect(videoTotal(preset, videoContext(preset, input, body))).toBe(
        videoTotal(preset, videoContext(preset, input)),
      )
    })
  }
})
