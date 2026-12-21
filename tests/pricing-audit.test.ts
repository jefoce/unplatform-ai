/* eslint-disable max-lines -- audit rows and calibration cases stay in one suite */

import fs from 'node:fs/promises'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { isNonEmptyString } from '@/core/guards'
import { getPreset } from '@/core/presets'
import { formatUsd } from '@/core/pricing/format'
import { IMAGES_DIR } from '@/server/paths'
import { registerOpenRouterPricing } from '@/server/providers/openrouter/pricing'
import { deleteImageFiles, listImages, saveImage } from '@/server/repos/images'
import { estimateGeneration } from '@/server/services/estimate-generation'
import { priceImage } from '@/server/services/image-price'
import { Price } from '@/ui/Price'

import { imagePreset } from './helpers/image-presets'
import {
  auditImageInput,
  expectAnchorWithinFivePercent,
  expectAuditRow,
  IMAGE_AUDIT_ROWS,
  imageGenerationInput,
  PROMPT_CHARS,
  videoDraft,
} from './helpers/pricing-audit'
import {
  ANCHOR_ROWS,
  FLUX_IMAGE_ROWS,
  FLUX_VIDEO_ROWS,
  fluxImageInput,
  learnedFluxRecord,
  MINIMAX_MAX_ROWS,
  withImageModel,
  withVideoModel,
} from './helpers/pricing-audit-cases'
import {
  MISSING_LINE_IMAGE_MODEL,
  MISSING_LINE_VIDEO_MODEL,
  OFFLINE_IMAGE_MODEL,
  OFFLINE_VIDEO_MODEL,
  stubSnapshotFetch,
} from './helpers/pricing-snapshot'
import { required } from './helpers/required'

registerOpenRouterPricing()

beforeEach(async () => {
  stubSnapshotFetch()
  await fs.mkdir(IMAGES_DIR, { recursive: true })

  for (const record of await listImages()) {
    await deleteImageFiles(record.id)
  }
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('calculator audit rows', () => {
  it.each(FLUX_VIDEO_ROWS)('FLUX 3.1 Video $name', async (row) => {
    const preset = getPreset('flux-3-1-video')
    const estimate = await estimateGeneration(videoDraft({ preset, ...row.draft }))

    expect(estimate.estimatedUsd).toBeCloseTo(row.usd, 6)
    expect(estimate.listUsd).toBeCloseTo(row.listUsd, 6)
  })

  it.each(MINIMAX_MAX_ROWS)('MiniMax H3 Max $name', async (row) => {
    const preset = getPreset('minimax-h3-max')
    const estimate = await estimateGeneration(videoDraft({ preset, ...row.draft }))

    expect(estimate.estimatedUsd).toBeCloseTo(row.usd, 6)
    expect(estimate.listUsd).toBeCloseTo(row.listUsd, 6)
    expect(estimate.priceSource).toBe('live')
    expect(estimate.isApproximate).toBe(false)
  })

  it.each(FLUX_IMAGE_ROWS)('FLUX 3.1 Image $name', async (row) => {
    const preset = imagePreset('flux-3-1-image')

    const price = await priceImage({
      preset,
      input: fluxImageInput(row.resolution, row.quality),
      promptChars: PROMPT_CHARS,
    })

    expect(price.quote.usd).toBeCloseTo(row.usd, 6)
  })

  it('prices Gemini Omni 720p 5s at the live audio rate', async () => {
    const preset = getPreset('gemini-omni-1.2-flash')

    const estimate = await estimateGeneration(
      videoDraft({ preset, resolution: '720p', duration: 5, quality: null, audio: true }),
    )

    const usd = required(estimate.estimatedUsd, 'usd')

    expect(Math.abs(usd - 0.34752)).toBeLessThanOrEqual(1e-4)
  })

  it('prices Hailuo 3 5s with two references', async () => {
    const preset = getPreset('minimax-h3')

    const estimate = await estimateGeneration(
      videoDraft({
        preset,
        resolution: '2K',
        duration: 5,
        quality: null,
        references: ['ref-1', 'ref-2'],
      }),
    )

    expect(estimate.estimatedUsd).toBeCloseTo(0.73, 6)
  })

  it('prices Wan 3.0 720p 5s at 40% off', async () => {
    const preset = getPreset('wan-3.0')

    const estimate = await estimateGeneration(
      videoDraft({ preset, resolution: '720p', duration: 5, quality: null }),
    )

    expect(estimate.estimatedUsd).toBeCloseTo(0.3, 6)
    expect(estimate.listUsd).toBeCloseTo(0.5, 6)
  })
})

describe('audit 3a plain image runs', () => {
  it.each(IMAGE_AUDIT_ROWS)('$name', async (row) => {
    const preset = imagePreset(row.presetId)

    const price = await priceImage({
      preset,
      input: auditImageInput(row),
      promptChars: PROMPT_CHARS,
    })

    expectAuditRow(row, price)
  })
})

describe('measured anchor rows', () => {
  it.each(ANCHOR_ROWS)('$name stays within 5%', async (row) => {
    const preset = imagePreset(row.presetId)

    const price = await priceImage({
      preset,
      input: auditImageInput(row),
      promptChars: PROMPT_CHARS,
    })

    expectAnchorWithinFivePercent(row, price)
  })
})

describe('no silent fallback', () => {
  it('returns unknown and logs one reason when a live video line is missing', async () => {
    const base = getPreset('flux-3-1-video')
    const preset = withVideoModel(base, 'test-flux-missing-720p', MISSING_LINE_VIDEO_MODEL)
    const draft = videoDraft({ preset, resolution: '720p', duration: 5, quality: 'high' })

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {
      return
    })

    const first = await estimateGeneration(draft)
    const second = await estimateGeneration(draft)

    expect(first.estimatedUsd).toBeNull()
    expect(second.estimatedUsd).toBeNull()
    expect(first.priceSource).toBe('unknown')
    expect(isNonEmptyString(first.reason)).toBe(true)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/720p|high|missing|unpriced|line/i)
  })

  it('returns unknown and logs one reason when a live image line is missing', async () => {
    const base = imagePreset('flux-3-1-image')
    const preset = withImageModel(base, 'test-flux-missing-2k', MISSING_LINE_IMAGE_MODEL)

    const input = imageGenerationInput({
      presetId: preset.id,
      resolution: '2K',
      quality: 'high',
    })

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {
      return
    })

    const first = await priceImage({ preset, input })
    const second = await priceImage({ preset, input })

    expect(first.quote.usd).toBeNull()
    expect(second.quote.usd).toBeNull()
    expect(first.estimatedUsd).toBeNull()
    expect(first.priceSource).toBe('unknown')
    expect(isNonEmptyString(first.quote.reason)).toBe(true)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toMatch(/2K|high|missing|unpriced|line/i)
  })

  it('uses an approximate fallback quote when live image pricing is unavailable', async () => {
    const base = imagePreset('flux-3-1-image')
    const preset = withImageModel(base, 'test-flux-offline', OFFLINE_IMAGE_MODEL)

    const price = await priceImage({
      preset,
      input: imageGenerationInput({
        presetId: preset.id,
        resolution: '1K',
        quality: 'high',
      }),
    })

    expect(price.priceSource).toBe('fallback')
    expect(price.quote.isApproximate).toBe(true)
    expect(required(price.quote.usd, 'usd')).toBeCloseTo(0.0225, 6)
  })

  it('uses an approximate fallback quote when live video pricing is unavailable', async () => {
    const base = getPreset('flux-3-1-video')
    const preset = withVideoModel(base, 'test-flux-offline-video', OFFLINE_VIDEO_MODEL)

    const estimate = await estimateGeneration(
      videoDraft({ preset, resolution: '720p', duration: 5, quality: 'high' }),
    )

    expect(estimate.priceSource).toBe('fallback')
    expect(estimate.isApproximate).toBe(true)
    expect(required(estimate.estimatedUsd, 'usd')).toBeCloseTo(0.6, 6)
  })
})

describe('calibration', () => {
  it('keeps the live exact lines over a far actual charge', async () => {
    const preset = imagePreset('flux-3-1-image')

    const input = imageGenerationInput({
      presetId: preset.id,
      resolution: '1K',
      quality: null,
    })

    await saveImage(learnedFluxRecord(preset, input))

    const price = await priceImage({ preset, input, promptChars: PROMPT_CHARS })

    expect(required(price.quote.usd, 'usd')).toBeCloseTo(0.0225, 6)
    expect(price.quote.listUsd).toBeCloseTo(0.0225, 6)
    expect(price.quote.isLearned).toBe(false)
    expect(price.quote.isApproximate).toBe(false)
  })
})

describe('one quote for chip and strike', () => {
  it('keeps listUsd, usd and the discount percent consistent', async () => {
    const preset = getPreset('flux-3-1-video')

    const estimate = await estimateGeneration(
      videoDraft({
        preset,
        resolution: '720p',
        duration: 5,
        quality: 'high',
        references: ['ref-1'],
      }),
    )

    const usd = required(estimate.estimatedUsd, 'estimatedUsd')
    const listUsd = required(estimate.listUsd, 'listUsd')

    expect(estimate.discount).toBeCloseTo(0.5, 6)
    expect(listUsd).toBeGreaterThan(usd)
    expect(usd / listUsd).toBeCloseTo(1 - estimate.discount, 6)
  })

  it('shows the percent off label only when listUsd is above usd', () => {
    const equalHtml = renderToStaticMarkup(
      createElement(Price, {
        current: 0.5,
        list: 0.5,
        discount: 0.15,
        format: formatUsd,
        showDiscountLabel: true,
      }),
    )

    const discountedHtml = renderToStaticMarkup(
      createElement(Price, {
        current: 0.325,
        list: 0.65,
        discount: 0.5,
        format: formatUsd,
        showDiscountLabel: true,
      }),
    )

    expect(equalHtml).not.toContain('% off')
    expect(discountedHtml).toContain('line-through')
    expect(discountedHtml).toContain('50% off')
  })
})
