import 'server-only'

import { randomInt, randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import { CATALOG_UNREACHABLE_REASON } from '@/core/catalog'
import { PRICING_VERSION, SEED_MAX, SUBMIT_GRACE_MS } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import { maskTransportOf } from '@/core/mask/input-images'
import { endpointText } from '@/core/mlx/mlx-text'
import { primaryBinding } from '@/core/presets/common/bindings'
import type { ImagePreset } from '@/core/presets/image/types'
import { imageUnitOf } from '@/core/pricing/quote'
import type { AttachedTo } from '@/core/schemas/attached-to'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ImageCost, ImageGenerationInput, ImageRecord } from '@/core/schemas/image-record'
import { PresetSnapshotSchema } from '@/core/schemas/preset-snapshot'
import type { UploadItem } from '@/core/schemas/upload-item'
import { missingReferenceText } from '@/core/validation/references'

import { HttpError } from '../errors'
import { endpointBlockReason } from '../health/endpoint-health'
import { awaitEndpointUsable } from '../health/endpoint-probe'
import { startImageSubmit } from '../jobs/image-submit-queue'
import { customRecordSource } from '../providers/custom/record-source'
import { saveImage } from '../repos/images'
import { getUpload } from '../repos/uploads'
import { customEndpointOrNull, customImagePrice } from './image-price'
import type { ImagePrice } from './image-price-types'
import { linkedVersionOf } from './linked-version'
import { maskFrameOf, recordInputFor } from './mask-frame'
import { uploadsSnapshot } from './upload-snapshot'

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

  const missingIndex = uploads.findIndex((upload) => {
    return isNil(upload) || upload.missing === true
  })

  if (missingIndex >= 0) {
    throw new HttpError(400, missingReferenceText(missingIndex))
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

interface ApplyRateStampParams {
  cost: ImageCost
  rateStamp: string | null
  isCustom: boolean
}

function applyRateStamp(params: ApplyRateStampParams): void {
  const { cost, rateStamp, isCustom } = params

  if (isCustom || isNil(rateStamp)) {
    return
  }

  cost.rateStamp = rateStamp
}

interface ApplyCustomCostParams {
  cost: ImageCost
  endpoint: CustomEndpoint
  preset: ImagePreset
  count: number
}

function applyCustomCost(params: ApplyCustomCostParams): void {
  const { cost, endpoint, preset, count } = params
  const customUsd = customImagePrice({ endpoint, preset, count })
  let perImageUsd: number | undefined

  if (!isNil(customUsd)) {
    perImageUsd = customUsd / count
  }

  cost.estimatedUsd = customUsd
  cost.perImageUsd = perImageUsd

  if (isNil(customUsd)) {
    cost.priceSource = 'unknown'
  } else {
    cost.priceSource = 'fallback'
  }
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

function setPerImageUsd(cost: ImageCost, perImageUsd: number | null): void {
  if (!isNil(perImageUsd)) {
    cost.perImageUsd = perImageUsd
  }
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
    throw new HttpError(
      400,
      endpointBlockReason(endpoint.id) ?? endpointText(endpoint.id, CATALOG_UNREACHABLE_REASON),
    )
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
    isApproximate: price.quote.isApproximate,
    actualUsd: null,
    billed: null,
    pricingVersion: PRICING_VERSION,
  }

  applyRateStamp({ cost, rateStamp: price.rateStamp, isCustom: !isNil(endpoint) })
  setPerImageUsd(cost, price.quote.perImageUsd)

  if (!isNil(endpoint)) {
    applyCustomCost({ cost, endpoint, preset, count: input.count })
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
