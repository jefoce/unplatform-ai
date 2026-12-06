import 'server-only'

import { randomInt, randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import { CATALOG_UNREACHABLE_REASON } from '@/core/catalog'
import { SEED_MAX, SUBMIT_GRACE_MS } from '@/core/constants'
import { maskInputImageCount } from '@/core/mask/input-images'
import { planImageCalls } from '@/core/plan-image-calls'
import { primaryBinding } from '@/core/presets/common/bindings'
import { endpointIdFromPresetId, isCustomPresetId } from '@/core/presets/custom'
import type { ImagePreset } from '@/core/presets/image/types'
import { imageQuoteContext, imageUnitOf, quoteWithFallback } from '@/core/pricing/quote'
import type { PriceQuote, SkuTable } from '@/core/pricing/types'
import { renderPromptForApi } from '@/core/prompt-tokens'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ImageCost, ImageGenerationInput, ImageRecord } from '@/core/schemas/image-record'
import { PresetSnapshotSchema } from '@/core/schemas/preset-snapshot'
import type { UploadItem } from '@/core/schemas/upload-item'

import { HttpError } from '../errors'
import { startImageSubmit } from '../jobs/image-submit-queue'
import { resolveRunPricing } from '../pricing/endpoints'
import { loadLivePricing } from '../pricing/live'
import { getEndpoint } from '../providers/custom/endpoint-source'
import { resolveCustomRunPrice } from '../providers/custom/pricing'
import { customRecordSource } from '../providers/custom/record-source'
import { saveImage } from '../repos/images'
import { getUpload } from '../repos/uploads'
import { awaitEndpointUsable, endpointBlockReason } from './endpoint-health'
import { uploadsSnapshot } from './upload-snapshot'

interface ImagePriceParams {
  preset: ImagePreset
  input: ImageGenerationInput
  promptChars?: number
}

interface ImagePrice extends Pick<ImageCost, 'estimatedUsd' | 'priceSource'> {
  quote: PriceQuote
}

interface CreateImageParams {
  preset: ImagePreset
  input: ImageGenerationInput
  price: ImagePrice
}

async function referenceUploads(input: ImageGenerationInput): Promise<UploadItem[]> {
  const uploads = await Promise.all(
    input.references.map((id) => {
      return getUpload(id)
    }),
  )

  const isMissing = uploads.some((upload) => {
    return isNil(upload)
  })

  if (isMissing) {
    throw new HttpError(400, 'A reference was not found')
  }

  const isNotImage = uploads.some((upload) => {
    return upload?.kind !== 'image'
  })

  if (isNotImage) {
    throw new HttpError(400, 'References must be images')
  }

  return uploads.filter((upload): upload is UploadItem => {
    return !isNil(upload)
  })
}

/**
 * Price of one image call, computed before the active cap lock.
 */
export async function priceImage(params: ImagePriceParams): Promise<ImagePrice> {
  const { preset, input, promptChars } = params
  const binding = primaryBinding(preset)
  let skus: SkuTable | undefined

  if (!isCustomPresetId(preset.id)) {
    const live = await loadLivePricing({
      provider: binding.provider,
      kind: 'image',
      modelId: binding.modelId,
      fallback: binding.pricing.fallback,
      presetId: preset.id,
    })

    if (live.source === 'live') {
      skus = live.skus
    }
  }

  const pricing = await resolveRunPricing({
    presetId: preset.id,
    pricing: binding.pricing,
    seconds: 1,
  })

  const result = quoteWithFallback({
    preset,
    binding: { ...binding, pricing },
    ctx: imageQuoteContext(preset, {
      ...input,
      inputImages: maskInputImageCount({ preset, input }),
      promptChars: promptChars ?? renderPromptForApi(input.prompt.trim(), preset).length,
    }),
    skus,
  })

  if (isNil(result)) {
    // A preset without a matching output line cannot be priced.
    throw new HttpError(400, 'This model cannot be priced')
  }

  return {
    estimatedUsd: result.total,
    priceSource: result.source,
    quote: {
      usd: result.total,
      perImageUsd: result.perUnit,
      unit: imageUnitOf(pricing),
      isApproximate: result.isApproximate,
    },
  }
}

interface CustomImagePriceParams {
  endpoint: CustomEndpoint
  preset: ImagePreset
  count: number
}

/**
 * A custom image bills one run per provider call, not per output.
 */
function customImagePrice(params: CustomImagePriceParams): number {
  const { endpoint, preset, count } = params
  const runPrice = resolveCustomRunPrice({ endpoint, preset, duration: 1 })

  return runPrice * planImageCalls(count, preset).length
}

/**
 * `custom.<endpointId>.<modelId>` is the only link from preset to endpoint.
 */
async function customEndpointOrNull(presetId: string): Promise<CustomEndpoint | null> {
  const endpointId = endpointIdFromPresetId(presetId)

  if (isNil(endpointId)) {
    return null
  }

  const endpoint = await getEndpoint(endpointId)

  if (isNil(endpoint)) {
    throw new HttpError(409, 'Endpoint removed')
  }

  return endpoint
}

function seedUsed(preset: ImagePreset, seed: number | null): number | null {
  if (!preset.seed) {
    return null
  }

  if (!isNil(seed)) {
    return seed
  }

  return randomInt(0, SEED_MAX)
}

/** Writes a grace record, then queues reference encoding and the calls. */
export async function createImage(params: CreateImageParams): Promise<ImageRecord> {
  const { preset, input, price } = params

  const uploads = await referenceUploads(input)
  const endpoint = await customEndpointOrNull(preset.id)

  if (!isNil(endpoint) && !(await awaitEndpointUsable(endpoint.id))) {
    throw new HttpError(400, endpointBlockReason(endpoint.id) ?? CATALOG_UNREACHABLE_REASON)
  }

  const binding = primaryBinding(preset)
  const now = new Date().toISOString()
  const isSeedLocked = preset.seed && !isNil(input.seed)
  const keptSeed = isSeedLocked ? input.seed : null

  const cost: ImageCost = {
    currency: 'USD',
    unit: imageUnitOf(binding.pricing),
    estimatedUsd: price.estimatedUsd,
    priceSource: price.priceSource,
    perImageUsd: price.quote.perImageUsd,
    isApproximate: price.quote.isApproximate,
    actualUsd: null,
    billed: null,
  }

  if (!isNil(endpoint)) {
    cost.estimatedUsd = customImagePrice({ endpoint, preset, count: input.count })
    cost.priceSource = 'fallback'
    cost.perImageUsd = cost.estimatedUsd / input.count
  }

  const record: ImageRecord = {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    status: 'submitting',
    provider: binding.provider,
    preset: { id: preset.id, title: preset.title, slug: binding.modelId },
    input: { ...input, references: [...input.references], seed: keptSeed },
    inputsSnapshot: uploadsSnapshot(uploads),
    submit: {
      stage: 'grace',
      notBefore: new Date(Date.now() + SUBMIT_GRACE_MS).toISOString(),
    },
    outputs: Array.from({ length: input.count }, (_, index) => {
      return { id: randomUUID(), index, status: 'pending' as const }
    }),
    seedUsed: seedUsed(preset, input.seed),
    seedLocked: isSeedLocked,
    cost,
  }

  if (!isNil(endpoint)) {
    record.source = customRecordSource(preset, endpoint)

    record.presetSnapshot = PresetSnapshotSchema.parse({
      id: preset.id,
      title: preset.title,
      family: preset.family,
    })
  }

  const saved = await saveImage(record)

  await startImageSubmit(saved.id)

  return saved
}
