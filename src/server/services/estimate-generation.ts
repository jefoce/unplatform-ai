import 'server-only'

import { isNil } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import type { GenerationEstimate } from '@/core/api/video'
import type { CatalogEntry } from '@/core/catalog'
import { referenceVideoSeconds } from '@/core/duration-limits'
import { inputForSubmit } from '@/core/normalize-input'
import type { ProviderBinding } from '@/core/presets/common/binding'
import { activeBinding, primaryBinding } from '@/core/presets/common/bindings'
import { endpointIdFromPresetId, isCustomPresetId } from '@/core/presets/custom'
import type { VideoPreset } from '@/core/presets/video/types'
import { lastVideoCalibrationActual, learnedQuoteUsd } from '@/core/pricing/calibration'
import type { PriceLine } from '@/core/pricing/line-types'
import { quoteWithFallback } from '@/core/pricing/quote'
import { quoteVideoWithFallback } from '@/core/pricing/quote-fallback'
import type { Quote, SkuTable } from '@/core/pricing/types'
import { type VideoPriceInput, videoQuoteContext } from '@/core/pricing/video-context'
import { canonicalizePrompt, referenceSlots } from '@/core/prompt-tokens'
import type { GenerationInput } from '@/core/schemas/generation-record'
import { type PriceInput, validateInput, validateSettings } from '@/core/validation/video'

import { findVideoPresetAny, getModelCatalog } from '../catalog/model-catalog'
import { ValidationError } from '../errors'
import { resolveRunPricing } from '../pricing/endpoints'
import { type LivePricing, loadLivePricing } from '../pricing/live'
import { getVideoProvider } from '../providers/registry'
import { getActiveCount, listGenerations } from '../repos/generations'
import { getObjectStore } from '../storage/registry'
import { loadUploads } from '../uploads/uploads'
import { videoEstimateResult } from './estimate-result'

export interface GenerationDraft {
  preset: VideoPreset
  input: GenerationInput
  uploads: UploadsById
}

interface DraftPriceDataParams {
  input: GenerationInput
  uploads: UploadsById
}

interface DraftPriceData {
  price: VideoPriceInput
  referenceSeconds: number
}

interface LiveQuoteLinesParams {
  live: LivePricing | null
  isList: boolean
}

interface LiveQuoteLines {
  lines?: readonly PriceLine[]
  skus?: SkuTable
}

function draftPriceData(params: DraftPriceDataParams): DraftPriceData {
  const { input, uploads } = params
  let references: readonly string[] = []

  if (input.tab === 'references') {
    references = input.references
  }

  const { counts } = referenceSlots(references, (id) => {
    return uploads[id]?.kind
  })

  const referenceSeconds = referenceVideoSeconds({ references, uploads })
  let frameImages = 0

  if (input.tab === 'frames') {
    if (!isNil(input.frames.start)) {
      frameImages += 1
    }

    if (!isNil(input.frames.end)) {
      frameImages += 1
    }
  }

  return {
    referenceSeconds,
    price: {
      resolution: input.resolution,
      aspect: input.aspectRatio,
      quality: input.quality,
      audio: input.audio,
      duration: input.duration,
      promptChars: input.prompt.length,
      references: counts,
      frameImages,
      referenceSeconds,
    },
  }
}

function liveQuoteLines(params: LiveQuoteLinesParams): LiveQuoteLines {
  const { live, isList } = params

  if (isNil(live) || live.source !== 'live') {
    return {}
  }

  let lines: readonly PriceLine[] | undefined
  let skus: SkuTable

  if (isList) {
    lines = live.listLines
    skus = live.listSkus
  } else {
    lines = live.lines
    skus = live.skus
  }

  if (!isNil(lines)) {
    return { lines }
  }

  return { skus }
}

interface EstimateSource {
  binding: ProviderBinding
  live: LivePricing | null
}

/** Validates one draft and loads only its referenced uploads. */
export async function loadDraft(raw: GenerationInput): Promise<GenerationDraft> {
  const preset = await findVideoPresetAny(raw.presetId)

  if (!preset) {
    throw new ValidationError(['Unknown model'])
  }

  const entry = await loadCatalogEntry(preset.id)
  const base = inputForSubmit(raw)
  const uploads = await loadUploads(base)
  const input = withCanonicalPrompt(base, uploads)

  const validation = validateInput({
    input,
    uploads,
    preset,
    ctx: {
      activeCount: await getActiveCount(),
      remoteConfigured: !isNil(getObjectStore()),
      modelStatus: entry?.status ?? 'unverified',
      modelReason: entry?.reason ?? null,
    },
  })

  if (!validation.ok) {
    throw new ValidationError(validation.errors)
  }

  return { preset, input, uploads }
}

/**
 * Uploads for a price-only draft. References are validated, prompt and seed
 * are skipped so the price can show early.
 */
export async function loadPriceDraft(raw: PriceInput): Promise<GenerationDraft> {
  const preset = await findVideoPresetAny(raw.presetId)

  if (!preset) {
    throw new ValidationError(['Unknown model'])
  }

  // Built-in presets are already known. Loading the full catalog here waits on
  // live pricing and every enabled custom endpoint before the price can show.
  if (isCustomPresetId(preset.id)) {
    await loadCatalogEntry(preset.id)
  }

  const input = inputForSubmit({ ...raw, prompt: '', seed: null })
  const uploads = await loadUploads(input)
  const validation = validateSettings({ input, uploads, preset })

  if (!validation.ok) {
    throw new ValidationError(validation.errors)
  }

  return { preset, input, uploads }
}

/** Missing and unconfigured models fail loudly. Unverified ones proceed. */
export async function loadCatalogEntry(presetId: string): Promise<CatalogEntry | undefined> {
  const { entries } = await getModelCatalog()

  const entry = entries.find((item) => {
    return item.presetId === presetId
  })

  if (isNil(entry)) {
    return undefined
  }

  if (entry.status === 'missing' || entry.status === 'no_provider' || entry.status === 'invalid') {
    throw new ValidationError([entry.reason ?? 'Model unavailable'])
  }

  return entry
}

/** Discounted and list totals for a validated draft. */
export async function estimateGeneration(draft: GenerationDraft): Promise<GenerationEstimate> {
  const { preset, input, uploads } = draft

  const { binding, live } = await estimateSource(preset)
  const discountPct = live?.discountPct ?? 0

  const pricing = await resolveRunPricing({
    presetId: preset.id,
    pricing: binding.pricing,
    seconds: input.duration,
  })

  const resolved = { ...binding, pricing }
  const { price, referenceSeconds } = draftPriceData({ input, uploads })
  const ctx = videoQuoteContext({ preset, input: price })

  const result = quoteVideoWithFallback({
    preset,
    binding: resolved,
    ctx,
    ...liveQuoteLines({ live, isList: false }),
  })

  const estimate = result.quote
  const records = await listGenerations()

  if (isNil(estimate)) {
    const unknown: GenerationEstimate = {
      estimatedUsd: null,
      listUsd: null,
      pricePerSec: null,
      priceSource: 'unknown',
      discount: discountPct,
      referenceSeconds,
      isApproximate: false,
      isLearned: false,
      reason: result.reason,
    }

    return unknown
  }

  let list: Quote | null = null

  if (discountPct > 0) {
    list = quoteWithFallback({
      preset,
      binding: resolved,
      ctx,
      ...liveQuoteLines({ live, isList: true }),
    })
  }

  const learnedUsd = learnedQuoteUsd(
    estimate.total,
    lastVideoCalibrationActual({
      preset,
      input,
      references: price.references,
      frameImages: price.frameImages,
      referenceSeconds,
      records,
    }),
  )

  return videoEstimateResult({
    estimate,
    list,
    learnedUsd,
    duration: input.duration,
    discountPct,
    referenceSeconds,
  })
}

/** Live pricing for the active binding. Custom endpoints never fetch live rates. */
async function estimateSource(preset: VideoPreset): Promise<EstimateSource> {
  if (!isNil(endpointIdFromPresetId(preset.id))) {
    return { binding: primaryBinding(preset), live: null }
  }

  const binding = activeBinding(preset, (item) => {
    return getVideoProvider(item.provider).isConfigured()
  })

  const live = await loadLivePricing({
    provider: binding.provider,
    kind: 'video',
    modelId: binding.modelId,
    fallback: binding.pricing.fallback,
    presetId: preset.id,
  })

  return { binding, live }
}

/** Canonical prompt slots from reference order. */
function withCanonicalPrompt(input: GenerationInput, uploads: UploadsById): GenerationInput {
  const { counts } = referenceSlots(input.references, (id) => {
    return uploads[id]?.kind
  })

  const prompt = canonicalizePrompt(input.prompt, counts)

  if (prompt === input.prompt) {
    return input
  }

  return { ...input, prompt }
}
