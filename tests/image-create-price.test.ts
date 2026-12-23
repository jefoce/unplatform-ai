import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { createImage as CreateImage } from '@/server/services/image-create'
import type { priceImage as PriceImage } from '@/server/services/image-price'

import type { ImagePreset } from '../src/core/presets/image/types'
import type { ImageGenerationInput, ImageRecord } from '../src/core/schemas/image-record'
import { imagePreset } from './helpers/image-presets'
import { required } from './helpers/required'

const ROOT = path.join(os.tmpdir(), `cf-image-create-price-${process.pid}-${Date.now()}`)
const IMAGES = path.join(ROOT, 'images')
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

vi.mock('@/server/jobs/image-submit-queue', () => {
  return { startImageSubmit: async () => {} }
})

let createImage: typeof CreateImage
let priceImage: typeof PriceImage

beforeAll(async () => {
  const createModule = await import('@/server/services/image-create')
  const priceModule = await import('@/server/services/image-price')

  createImage = createModule.createImage
  priceImage = priceModule.priceImage
})

beforeEach(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
  await fs.mkdir(IMAGES, { recursive: true })

  const { listImages } = await import('@/server/repos/images')

  await listImages()
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT

    return
  }

  process.env.STORAGE_ROOT = PREVIOUS_ROOT
})

function input(): ImageGenerationInput {
  return {
    presetId: 'seedream-5-0-flash',
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    references: [],
    seed: null,
  }
}

function fluxMaskInput(): ImageGenerationInput {
  return {
    ...input(),
    presetId: 'flux-3-1-image',
    maskPrimaryImageId: '00000000-0000-4000-8000-000000000001',
    maskMode: {
      transport: 'guide',
      feather: 0,
      regions: [{ index: 1, maskId: 'mask-1', refIds: [] }],
    },
  }
}

describe('image create price', () => {
  it('stores the preset fallback price and rate stamp when no live table is available', async () => {
    const preset = imagePreset('seedream-5-0-flash')
    const imageInput = input()
    const price = await priceImage({ preset, input: imageInput })

    const record: ImageRecord = await createImage({ preset, input: imageInput, price })

    expect(record.cost.priceSource).toBe('fallback')
    expect(record.cost.estimatedUsd).toBeGreaterThan(0)
    expect(record.cost.perImageUsd).toBeCloseTo(required(price.quote.perImageUsd, 'perImageUsd'))
    expect(record.cost.isApproximate).toBe(price.quote.isApproximate)
    expect(record.cost.rateStamp).toBe(required(price.rateStamp, 'rateStamp'))
  })

  it('prices a FLUX 3.1 mask run from the fallback output line', async () => {
    const preset = imagePreset('flux-3-1-image')
    const imageInput = fluxMaskInput()
    const price = await priceImage({ preset, input: imageInput })

    expect(price.estimatedUsd).toBeCloseTo(0.0225)
    expect(price.priceSource).toBe('fallback')
    expect(price.quote.usd).toBeCloseTo(0.0225)
    expect(price.quote.perImageUsd).toBeCloseTo(0.0225)
    expect(price.quote.isLearned).toBe(false)

    const record: ImageRecord = await createImage({ preset, input: imageInput, price })

    expect(record.cost.estimatedUsd).toBeCloseTo(0.0225)
    expect(record.cost.perImageUsd).toBeCloseTo(0.0225)
    expect(record.cost.rateStamp).toBe(required(price.rateStamp, 'rateStamp'))
  })

  it('still refuses an unpriced preset', async () => {
    const base = imagePreset('seedream-5-0-flash')
    const binding = base.bindings[0]

    const unpriced: ImagePreset = {
      ...base,
      bindings: [{ ...binding, pricing: { ...binding.pricing, fallback: {} } }],
    }

    await expect(priceImage({ preset: unpriced, input: input() })).rejects.toMatchObject({
      status: 400,
      message: 'This model cannot be priced',
    })
  })
})
