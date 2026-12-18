import { describe, expect, it } from 'vitest'

import {
  imageRegenerateDescription,
  videoRegenerateDescription,
} from '@/features/history/actions/regenerate-confirm'
import { priceImage } from '@/server/services/image-price'

import { findPreset } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import { formatUsd } from '../src/core/pricing/format'
import type { PricingInfo } from '../src/core/pricing/types'
import type { GenerationRecord } from '../src/core/schemas/generation-record'
import type { RecordSource } from '../src/core/schemas/record-source'
import { imageItem, REFERENCE_ID } from './helpers/image-details-fixture'
import { imagePreset } from './helpers/image-presets'
import { required } from './helpers/required'

const CUSTOM_SOURCE: RecordSource = {
  kind: 'custom',
  instanceId: 'ep1',
  badge: 'CU1',
  presetTitle: 'Local Wan',
  workflowName: null,
  endpointLabel: 'Studio PC',
  local: true,
}

interface RecordParams {
  presetId: string
  presetTitle: string
  resolution: GenerationRecord['input']['resolution']
  referenceSeconds: number
  estimatedUsd?: number
  source?: RecordSource
  provider?: GenerationRecord['provider']
}

function record(params: RecordParams): GenerationRecord {
  const {
    presetId,
    presetTitle,
    resolution,
    referenceSeconds,
    estimatedUsd = 0,
    source,
    provider = 'openrouter',
  } = params

  const createdAt = '2026-01-01T00:00:00.000Z'

  return {
    id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
    createdAt,
    updatedAt: createdAt,
    status: 'completed',
    provider,
    source,
    input: {
      presetId,
      tab: 'references',
      prompt: 'a cat',
      audio: true,
      duration: 5,
      aspectRatio: '16:9',
      resolution,
      quality: null,
      frames: { start: null, end: null },
      references: ['3f2504e0-4f89-41d3-9a0c-0305e82c3302'],
      seed: null,
    },
    preset: { id: presetId, title: presetTitle, slug: presetId },
    inputsSnapshot: {
      '3f2504e0-4f89-41d3-9a0c-0305e82c3302': {
        kind: 'video',
        originalName: 'ref.mp4',
        source: 'file',
      },
    },
    seedUsed: null,
    favorite: false,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      pricePerSec: 0,
      priceSource: 'mock',
      estimatedUsd,
      actualUsd: null,
      referenceSeconds,
      isByok: false,
      billed: null,
    },
  }
}

describe('video regenerate quote', () => {
  it('bills the persisted Wan reference seconds', () => {
    const text = videoRegenerateDescription(
      record({
        presetId: 'wan-3.0',
        presetTitle: 'Wan 3.0',
        resolution: '1080p',
        referenceSeconds: 10,
      }),
    )

    expect(text).toBe('Regenerate this video for ≈ $3.00?')
  })

  it('bills the persisted Seedance reference seconds', () => {
    const text = videoRegenerateDescription(
      record({
        presetId: 'seedance-2.0',
        presetTitle: 'Seedance 2.0',
        resolution: '720p',
        referenceSeconds: 3,
      }),
    )

    expect(text).toBe('Regenerate this video for ≈ $0.743?')
  })

  it('uses live catalog lines when the catalog entry is live', () => {
    const source = record({
      presetId: 'wan-3.0',
      presetTitle: 'Wan 3.0',
      resolution: '1080p',
      referenceSeconds: 10,
    })

    const preset = required(findPreset('wan-3.0'), 'wan-3.0')
    const skus = primaryBinding(preset).pricing.fallback

    const pricing: PricingInfo = {
      skus,
      listSkus: skus,
      discount: 0,
      source: 'live',
      fetchedAt: '2026-12-18T00:00:00.000Z',
    }

    expect(videoRegenerateDescription(source, pricing)).toBe('Regenerate this video for $3.00?')
  })

  it('falls back to zero seconds on a record from before the field existed', () => {
    const source = record({
      presetId: 'wan-3.0',
      presetTitle: 'Wan 3.0',
      resolution: '1080p',
      referenceSeconds: 0,
    })

    expect(videoRegenerateDescription(source)).toBe('Regenerate this video for ≈ $1.00?')
  })
})

describe('custom regenerate estimate', () => {
  it('shows the stored per-run estimate without quoting the endpoint', () => {
    const text = videoRegenerateDescription(
      record({
        presetId: 'custom.ep1.wan22',
        presetTitle: 'Local Wan',
        resolution: '1080p',
        referenceSeconds: 10,
        estimatedUsd: 2.5,
        source: CUSTOM_SOURCE,
        provider: 'custom',
      }),
    )

    expect(text).toBe('Regenerate this video for ≈ $2.50?')
  })

  it('shows the stored per-second total estimate', () => {
    const text = videoRegenerateDescription(
      record({
        presetId: 'custom.ep1.wan22',
        presetTitle: 'Local Wan',
        resolution: '1080p',
        referenceSeconds: 10,
        estimatedUsd: 0.4,
        source: CUSTOM_SOURCE,
        provider: 'custom',
      }),
    )

    expect(text).toBe('Regenerate this video for ≈ $0.40?')
  })

  it('hides the price for a free local run', () => {
    const text = videoRegenerateDescription(
      record({
        presetId: 'custom.ep1.wan22',
        presetTitle: 'Local Wan',
        resolution: '1080p',
        referenceSeconds: 10,
        source: CUSTOM_SOURCE,
        provider: 'custom',
      }),
    )

    expect(text).toBe('Regenerate this video?')
  })

  it('still quotes an API record and ignores its stored estimate', () => {
    const text = videoRegenerateDescription(
      record({
        presetId: 'wan-3.0',
        presetTitle: 'Wan 3.0',
        resolution: '1080p',
        referenceSeconds: 10,
        estimatedUsd: 99,
      }),
    )

    expect(text).toBe('Regenerate this video for ≈ $3.00?')
  })

  it('shows the stored estimate for an image record', () => {
    const item = imageItem({
      source: { ...CUSTOM_SOURCE, presetTitle: 'Local Image' },
      estimatedUsd: 2.5,
    })

    expect(imageRegenerateDescription(item)).toBe('Regenerate 1 image for ≈ $2.50?')
  })

  it('hides the price for a free local image run', () => {
    const item = imageItem({
      source: { ...CUSTOM_SOURCE, presetTitle: 'Local Image' },
      estimatedUsd: 0,
    })

    expect(imageRegenerateDescription(item)).toBe('Regenerate 1 image?')
  })
})

function expectedRegenerate(item: ReturnType<typeof imageItem>, total: number): string {
  return `Regenerate ${String(item.source.input.count)} image for ≈ ${formatUsd(total)}?`
}

describe('image regenerate quote matches priceImage', () => {
  const PRESET_ID = 'gpt-image-2.5-sunburst'
  const preset = imagePreset(PRESET_ID)

  const REGION_ONE = { index: 1, maskId: 'mask-1', refIds: [] }
  const REGION_TWO = { index: 2, maskId: 'mask-2', refIds: [] }

  it('prices a guide mask record like priceImage', async () => {
    const item = imageItem({
      presetId: PRESET_ID,
      prompt: 'replace the sky',
      references: [REFERENCE_ID],
      maskPrimaryImageId: REFERENCE_ID,
      maskMode: { regions: [REGION_ONE], transport: 'guide' },
    })

    const price = await priceImage({ preset, input: item.source.input })

    expect(imageRegenerateDescription(item)).toBe(
      expectedRegenerate(item, required(price.estimatedUsd, 'estimatedUsd')),
    )
  })

  it('prices a native-areas mask record like priceImage', async () => {
    const item = imageItem({
      presetId: PRESET_ID,
      prompt: 'replace the sky',
      references: [REFERENCE_ID],
      maskPrimaryImageId: REFERENCE_ID,
      maskMode: { regions: [REGION_ONE, REGION_TWO], transport: 'native-areas' },
    })

    const price = await priceImage({ preset, input: item.source.input })

    expect(imageRegenerateDescription(item)).toBe(
      expectedRegenerate(item, required(price.estimatedUsd, 'estimatedUsd')),
    )
  })
})
