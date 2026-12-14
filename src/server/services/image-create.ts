import 'server-only'

import { randomInt, randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import { CATALOG_UNREACHABLE_REASON } from '@/core/catalog'
import { SEED_MAX, SUBMIT_GRACE_MS } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import { maskTransportOf } from '@/core/mask/input-images'
import { planImageCalls } from '@/core/plan-image-calls'
import { primaryBinding } from '@/core/presets/common/bindings'
import { endpointIdFromPresetId, isCustomPresetId } from '@/core/presets/custom'
import type { ImagePreset } from '@/core/presets/image/types'
import { imagePriceContext } from '@/core/pricing/image-context'
import { imageUnitOf, quoteWithFallback } from '@/core/pricing/quote'
import type { PriceQuote, Quote, SkuTable } from '@/core/pricing/types'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type {
  AttachedTo,
  ImageCost,
  ImageGenerationInput,
  ImageRecord,
} from '@/core/schemas/image-record'
import { PresetSnapshotSchema } from '@/core/schemas/preset-snapshot'
import type { UploadItem } from '@/core/schemas/upload-item'

import { HttpError } from '../errors'
import { startImageSubmit } from '../jobs/image-submit-queue'
import { resolveRunPricing } from '../pricing/endpoints'
import { type LivePricing, loadLivePricing } from '../pricing/live'
import { getEndpoint } from '../providers/custom/endpoint-source'
import { resolveCustomRunPrice } from '../providers/custom/pricing'
import { customRecordSource } from '../providers/custom/record-source'
import { saveImage } from '../repos/images'
import { getUpload } from '../repos/uploads'
import { awaitEndpointUsable, endpointBlockReason } from './endpoint-health'
import { linkedVersionOf } from './linked-version'
import { maskFrameOf, maskOutputPixels, recordInputFor } from './mask-frame'
import { uploadsSnapshot } from './upload-snapshot'

interface ImagePriceParams {
  preset: ImagePreset
  input: ImageGenerationInput
  promptChars?: number
}

interface ImagePrice extends Pick<ImageCost, 'priceSource'> {
  estimatedUsd: number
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
  const transport = maskTransportOf({ preset, input })
  const outputPixels = await maskOutputPixels({ input, transport })
  const binding = primaryBinding(preset)
  let skus: SkuTable | undefined
  let live: LivePricing | null = null

  if (!isCustomPresetId(preset.id)) {
    live = await loadLivePricing({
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

  const resolved = { ...binding, pricing }
  const ctx = imagePriceContext({ preset, input, promptChars, outputPixels })
  const result = quoteWithFallback({ preset, binding: resolved, ctx, skus })

  if (isNil(result)) {
    // A preset without a matching output line cannot be priced.
    throw new HttpError(400, 'This model cannot be priced')
  }

  const discount = live?.discountPct ?? 0
  let list: Quote | null = null

  if (discount > 0) {
    list = quoteWithFallback({ preset, binding: resolved, ctx, skus: live?.listSkus })
  }

  return {
    estimatedUsd: result.total,
    priceSource: result.source,
    quote: {
      usd: result.total,
      listUsd: list?.total ?? result.total,
      discount,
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
 * Null when the model has no run price.
 */
function customImagePrice(params: CustomImagePriceParams): number | null {
  const { endpoint, preset, count } = params
  const runPrice = resolveCustomRunPrice({ endpoint, preset, duration: 1 })

  if (isNil(runPrice)) {
    return null
  }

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

/**
 * Source record version a mask run writes into.
 * Undefined when the primary is an upload or not a record version.
 */
export async function attachedToOf(input: ImageGenerationInput): Promise<AttachedTo | undefined> {
  const recordId = input.maskSourceRecordId

  if (!isNonEmptyString(recordId)) {
    return undefined
  }

  const docVersionId = input.maskDoc?.primaryVersionId

  if (isNonEmptyString(docVersionId)) {
    return { recordId, versionId: docVersionId }
  }

  if (!isNonEmptyString(input.maskPrimaryImageId)) {
    return undefined
  }

  const upload = await getUpload(input.maskPrimaryImageId)

  if (isNonEmptyString(upload?.refVersionId)) {
    return { recordId, versionId: upload.refVersionId }
  }

  if (isNil(upload)) {
    return undefined
  }

  const linkedVersionId = await linkedVersionOf({ recordId, upload })

  if (!isNonEmptyString(linkedVersionId)) {
    return undefined
  }

  return { recordId, versionId: linkedVersionId }
}

/**
 * Writes a grace record, then queues reference encoding and the calls.
 */
export async function createImage(params: CreateImageParams): Promise<ImageRecord> {
  const { preset, input, price } = params

  const uploads = await referenceUploads(input)
  const maskTransport = maskTransportOf({ preset, input })
  const maskFrame = await maskFrameOf({ input, transport: maskTransport })
  const endpoint = await customEndpointOrNull(preset.id)

  if (!isNil(endpoint) && !(await awaitEndpointUsable(endpoint.id))) {
    throw new HttpError(400, endpointBlockReason(endpoint.id) ?? CATALOG_UNREACHABLE_REASON)
  }

  const attachedTo = await attachedToOf(input)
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
    const customUsd = customImagePrice({ endpoint, preset, count: input.count })
    let perImageUsd: number | undefined

    if (!isNil(customUsd)) {
      perImageUsd = customUsd / input.count
    }

    cost.estimatedUsd = customUsd
    cost.perImageUsd = perImageUsd

    if (isNil(customUsd)) {
      cost.priceSource = 'unknown'
    } else {
      cost.priceSource = 'fallback'
    }
  }

  const recordInput = recordInputFor({ input, keptSeed, maskFrame })

  const record: ImageRecord = {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    status: 'submitting',
    provider: binding.provider,
    preset: { id: preset.id, title: preset.title, slug: binding.modelId },
    attachedTo,
    input: recordInput,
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
