import 'server-only'

import { isNil } from 'lodash-es'

import { MAX_INLINE_MEDIA_MB } from '@/core/constants'
import type { ImagePreset } from '@/core/presets/image/types'
import type { PricingConfig } from '@/core/pricing/types'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ImageGenerationInput } from '@/core/schemas/image-record'

import { HttpError } from '../../errors'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { getEndpointsSync } from '../../providers/custom/endpoint-source'
import { createCustomImageProvider } from '../../providers/custom/image'
import { encodeResult } from './compose'
import type { CleanUpResult } from './engine'

const CLEAN_UP_PRICING: PricingConfig = { formula: 'perRun', skuRules: [], fallback: {} }

const CLEAN_UP_CUSTOM_PRESET_ID = 'clean-up-custom'

const MAX_INLINE_BYTES = MAX_INLINE_MEDIA_MB * 1024 * 1024

function customPreset(modelId: string): ImagePreset {
  return {
    id: CLEAN_UP_CUSTOM_PRESET_ID,
    title: 'Clean up',
    family: 'custom',
    description: 'Masks one region with a custom ComfyUI clean up model',
    icon: 'sparkles',
    resolutions: null,
    defaultResolution: null,
    aspectRatios: [],
    defaultAspectRatio: '1:1',
    qualities: null,
    defaultQuality: null,
    backgrounds: null,
    defaultBackground: null,
    params: ['input_references'],
    maxN: 1,
    referenceMax: 1,
    maskMax: 1,
    seed: false,
    promptMaxChars: 0,
    promptOptional: true,
    refLabel: '{n}',
    bindings: [{ provider: 'custom', modelId, pricing: CLEAN_UP_PRICING }],
    errors: [],
  }
}

function customInput(preset: ImagePreset): ImageGenerationInput {
  return {
    presetId: preset.id,
    prompt: '',
    count: 1,
    aspectRatio: 'auto',
    resolution: null,
    quality: null,
    background: null,
    references: ['source'],
    maskPrimaryImageId: null,
    maskRefIds: [],
    masks: [],
    maskSourceRecordId: null,
    seed: null,
  }
}

// ponytail: the first enabled endpoint serves every custom model id.
// A per-endpoint model cache would let each id resolve its own endpoint.
function findEndpoint(modelId: string): CustomEndpoint {
  const endpoint = getEndpointsSync().find((candidate) => {
    return candidate.enabled
  })

  if (isNil(endpoint)) {
    throw new HttpError(409, `The Clean up engine ${modelId} has no custom endpoint`)
  }

  return endpoint
}

interface CustomSource {
  width: number
  height: number
  format: string | undefined
  hasAlpha: boolean
  dataUrl: string
}

async function readSource(sourceFile: string): Promise<CustomSource> {
  return sharpQueue.run(async () => {
    const metadata = await sharp(sourceFile, SHARP_INPUT_OPTIONS).metadata()

    const { data, info } = await sharp(sourceFile, SHARP_INPUT_OPTIONS)
      .rotate()
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    const png = await sharp(data, {
      raw: { width: info.width, height: info.height, channels: 4 },
    })
      .png()
      .toBuffer()

    if (png.length > MAX_INLINE_BYTES) {
      const mb = Math.ceil(png.length / (1024 * 1024))

      throw new HttpError(
        413,
        `The source is too large to send inline (${mb} MB, max ${MAX_INLINE_MEDIA_MB} MB)`,
      )
    }

    return {
      width: info.width,
      height: info.height,
      format: metadata.format,
      hasAlpha: metadata.hasAlpha ?? false,
      dataUrl: `data:image/png;base64,${png.toString('base64')}`,
    }
  })
}

interface CustomCleanUpParams {
  sourceFile: string
  maskPng: Buffer
  modelId: string
}

/**
 * Runs a custom ComfyUI clean up model as one masked image job.
 * Result is resized back to the source size when the provider changed it.
 */
export async function runCustomCleanUp(params: CustomCleanUpParams): Promise<CleanUpResult> {
  const { sourceFile, maskPng, modelId } = params
  const endpoint = findEndpoint(modelId)
  const preset = customPreset(modelId)
  const source = await readSource(sourceFile)

  const provider = createCustomImageProvider(endpoint)

  const result = await provider.generate({
    preset,
    input: customInput(preset),
    references: [{ id: 'source', dataUrl: source.dataUrl }],
    masks: [
      {
        dataUrl: `data:image/png;base64,${maskPng.toString('base64')}`,
        prompt: null,
        refIndex: null,
      },
    ],
  })

  const first = result.items[0]

  if (isNil(first) || 'error' in first) {
    throw new HttpError(502, 'The clean up model returned no image')
  }

  const decoded = Buffer.from(first.b64, 'base64')

  const meta = await sharpQueue.run(() => {
    return sharp(decoded, SHARP_INPUT_OPTIONS).metadata()
  })

  let image = decoded

  if (meta.width !== source.width || meta.height !== source.height) {
    console.warn('Clean up result resized to the source size')

    image = await sharpQueue.run(() => {
      return sharp(decoded, SHARP_INPUT_OPTIONS)
        .resize(source.width, source.height, { kernel: 'lanczos3' })
        .png()
        .toBuffer()
    })
  }

  const { data, info } = await sharpQueue.run(() => {
    return sharp(image, SHARP_INPUT_OPTIONS)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  })

  const encoded = await encodeResult({
    pixels: data,
    width: info.width,
    height: info.height,
    format: source.format,
  })

  return {
    data: encoded.data,
    width: source.width,
    height: source.height,
    ext: encoded.ext,
    hasAlpha: source.hasAlpha,
  }
}
