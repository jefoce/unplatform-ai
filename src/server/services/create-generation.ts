import 'server-only'

import { randomInt, randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import { activeLimitFor } from '@/core/active-runs'
import type { UploadsById } from '@/core/api/uploads'
import { PRICE_CHANGED_STATUS } from '@/core/api/video'
import { CATALOG_UNREACHABLE_REASON } from '@/core/catalog'
import {
  MAX_ACTIVE_JOBS,
  MAX_REQUEST_MB,
  PRICING_VERSION,
  REQUEST_RESERVE_MB,
  SEED_MAX,
  SUBMIT_GRACE_MS,
} from '@/core/constants'
import type { ReferencePlan } from '@/core/media/media-types'
import { endpointText } from '@/core/mlx/mlx-text'
import type { ProviderBinding } from '@/core/presets/common/binding'
import { activeBinding, primaryBinding } from '@/core/presets/common/bindings'
import { endpointIdFromPresetId } from '@/core/presets/custom'
import type { VideoPreset } from '@/core/presets/video/types'
import { formatUsd } from '@/core/pricing/format'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type {
  GenerationCost,
  GenerationInput,
  GenerationRecord,
  InputSnapshot,
  PriceSource,
} from '@/core/schemas/generation-record'
import { PresetSnapshotSchema } from '@/core/schemas/preset-snapshot'

import { HttpError } from '../errors'
import { endpointBlockReason } from '../health/endpoint-health'
import { awaitEndpointUsable } from '../health/endpoint-probe'
import { startSubmit } from '../jobs/submit-queue'
import { encodeImages } from '../media/image-data-url'
import { getEndpoint } from '../providers/custom/endpoint-source'
import { resolveCustomRunPrice } from '../providers/custom/pricing'
import { customRecordSource } from '../providers/custom/record-source'
import { getVideoProvider } from '../providers/registry'
import { listActiveGenerations, saveGeneration } from '../repos/generations'
import { withLock } from '../sync/lock'
import { editTargetOf } from './edit-target'
import { estimateGeneration, loadDraft } from './estimate-generation'
import { snapshotItem } from './upload-snapshot'

/**
 * `id` is chosen by a caller that has to know later whether the run was saved.
 * `expectedUsd` is the price the user agreed to. A different one stops the run before
 * anything is saved.
 */
interface CreateGenerationOptions {
  id?: string
  expectedUsd?: number
}

/**
 * Compares the prices as the user reads them, so every change that shows is asked again.
 */
function assertExpectedPrice(price: PriceResult, expectedUsd: number | undefined): void {
  if (isNil(expectedUsd)) {
    return
  }

  if (isNil(price.estimatedUsd) || formatUsd(price.estimatedUsd) !== formatUsd(expectedUsd)) {
    throw new HttpError(PRICE_CHANGED_STATUS, 'The price changed')
  }
}

/** Validates, writes a grace record, then queues upload and submit in the background. */
export async function createGeneration(
  raw: GenerationInput,
  options: CreateGenerationOptions = {},
): Promise<GenerationRecord> {
  const { preset, input, uploads } = await loadDraft(raw)
  const endpointId = endpointIdFromPresetId(preset.id)
  let endpoint: CustomEndpoint | null = null

  if (!isNil(endpointId)) {
    endpoint = await getEndpoint(endpointId)

    if (isNil(endpoint)) {
      throw new HttpError(409, 'Endpoint removed')
    }

    if (!(await awaitEndpointUsable(endpoint.id))) {
      throw new HttpError(
        400,
        endpointBlockReason(endpoint.id) ?? endpointText(endpoint.id, CATALOG_UNREACHABLE_REASON),
      )
    }
  }

  let binding: ProviderBinding
  let price: PriceResult

  if (isNil(endpoint)) {
    binding = activeBinding(preset, (item) => {
      return getVideoProvider(item.provider).isConfigured()
    })

    price = await quoteEstimate({ preset, input, uploads })
  } else {
    binding = primaryBinding(preset)
    price = customPrice({ endpoint, preset, duration: input.duration })
  }

  assertExpectedPrice(price, options.expectedUsd)

  const encoded = await encodeImages({
    uploads: Object.values(uploads),
    preset,
    budgetBytes: MAX_REQUEST_MB * 1024 * 1024 - REQUEST_RESERVE_MB * 1024 * 1024,
  })

  const now = new Date().toISOString()

  const record: GenerationRecord = {
    id: options.id ?? randomUUID(),
    createdAt: now,
    updatedAt: now,
    status: 'submitting',
    provider: binding.provider,
    input: { ...input, frames: { ...input.frames }, references: [...input.references] },
    preset: { id: preset.id, title: preset.title, slug: binding.modelId },
    inputsSnapshot: snapshot(uploads, encoded.plan),
    submit: {
      stage: 'grace',
      notBefore: new Date(Date.now() + SUBMIT_GRACE_MS).toISOString(),
    },
    seedUsed: input.seed ?? randomInt(0, SEED_MAX),
    attachedTo: await editTargetOf(input, uploads),
    favorite: false,
    cost: costOf(price),
  }

  if (!isNil(endpoint)) {
    record.source = customRecordSource(preset, endpoint)

    record.presetSnapshot = PresetSnapshotSchema.parse({
      id: preset.id,
      title: preset.title,
      family: preset.family,
    })
  }

  const saved = await saveWithinLimit(record)

  await startSubmit(saved.id)

  return saved
}

async function saveWithinLimit(record: GenerationRecord): Promise<GenerationRecord> {
  return withLock('active-generations', async () => {
    const { count, max } = activeLimitFor({
      presetId: record.input.presetId,
      active: await listActiveGenerations(),
      cloudMax: MAX_ACTIVE_JOBS,
    })

    if (count >= max) {
      throw new HttpError(429, `${max} videos already generating. Wait for one to finish.`)
    }

    return saveGeneration(record)
  })
}

interface PriceResult {
  estimatedUsd: number | null
  pricePerSec: number | null
  priceSource: PriceSource
  referenceSeconds: number | undefined
  rateStamp: string | null
}

function costOf(price: PriceResult): GenerationCost {
  const cost: GenerationCost = {
    currency: 'USD',
    pricePerSec: price.pricePerSec,
    priceSource: price.priceSource,
    estimatedUsd: price.estimatedUsd,
    actualUsd: null,
    referenceSeconds: price.referenceSeconds,
    isByok: null,
    billed: null,
    pricingVersion: PRICING_VERSION,
  }

  applyRateStamp(cost, price.rateStamp)

  return cost
}

interface QuoteParams {
  preset: VideoPreset
  input: GenerationInput
  uploads: UploadsById
}

async function quoteEstimate(params: QuoteParams): Promise<PriceResult> {
  const { preset, input, uploads } = params
  const estimate = await estimateGeneration({ preset, input, uploads })

  if (estimate.priceSource === 'unknown' || isNil(estimate.estimatedUsd)) {
    throw new HttpError(409, 'Price unavailable for this model')
  }

  if (isNil(estimate.pricePerSec)) {
    throw new HttpError(409, 'Price unavailable for this model')
  }

  return {
    estimatedUsd: estimate.estimatedUsd,
    pricePerSec: estimate.pricePerSec,
    priceSource: estimate.priceSource,
    referenceSeconds: estimate.referenceSeconds,
    rateStamp: estimate.rateStamp ?? null,
  }
}

interface CustomPriceParams {
  endpoint: CustomEndpoint
  preset: VideoPreset
  duration: number
}

function customPrice(params: CustomPriceParams): PriceResult {
  const { endpoint, preset, duration } = params
  const estimatedUsd = resolveCustomRunPrice({ endpoint, preset, duration })

  if (isNil(estimatedUsd)) {
    return {
      estimatedUsd: null,
      pricePerSec: null,
      priceSource: 'unknown',
      referenceSeconds: undefined,
      rateStamp: null,
    }
  }

  const pricePerSec =
    endpoint.pricing.mode === 'perSecond'
      ? endpoint.pricing.usd
      : estimatedUsd / Math.max(duration, 1)

  return {
    estimatedUsd,
    pricePerSec,
    priceSource: 'fallback',
    referenceSeconds: undefined,
    rateStamp: null,
  }
}

function applyRateStamp(cost: GenerationCost, rateStamp: string | null): void {
  if (isNil(rateStamp)) {
    return
  }

  cost.rateStamp = rateStamp
}

function snapshot(uploads: UploadsById, plan: ReferencePlan): InputSnapshot {
  const sent = new Map(
    plan.images.map((image) => {
      return [image.id, image]
    }),
  )

  return Object.fromEntries(
    Object.values(uploads).map((upload) => {
      const image = sent.get(upload.id)
      const item = snapshotItem(upload)

      if (image) {
        item.sentWidth = image.width
        item.sentHeight = image.height
        item.sentBytes = image.bytes
        item.format = image.format
        item.flattened = image.flattened
      }

      return [upload.id, item] as const
    }),
  )
}
