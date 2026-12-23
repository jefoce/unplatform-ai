import { afterEach, describe, expect, it, vi } from 'vitest'

import * as imageValidation from '@/core/validation/image'

import { imagePreset } from './helpers/image-presets'

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

vi.mock('@/server/catalog/model-catalog', async () => {
  const { findImagePreset } = await import('@/core/presets/image')

  return {
    findImagePresetAny: async (presetId: string) => {
      return findImagePreset(presetId)
    },
  }
})

const { POST } = await import('@/app/api/images/estimate/route')

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

const PRESET = imagePreset('gemini-nano-banana-2.1')

function request(body: unknown): Request {
  return new Request('http://localhost/api/images/estimate', {
    method: 'POST',
    headers: { host: 'localhost', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

const BODY = {
  presetId: PRESET.id,
  count: 1,
  aspectRatio: PRESET.defaultAspectRatio,
  resolution: PRESET.defaultResolution,
  quality: PRESET.defaultQuality,
  background: PRESET.defaultBackground,
  references: [],
  seed: null,
  promptChars: 5,
}

const FLUX_MASK_BODY = {
  presetId: 'flux-3-1-image',
  count: 1,
  aspectRatio: '1:1',
  resolution: '1K',
  quality: 'high',
  background: null,
  references: [],
  seed: null,
  maskPrimaryImageId: '00000000-0000-4000-8000-000000000001',
  maskMode: {
    transport: 'guide',
    feather: 0,
    regions: [{ index: 1, maskId: 'mask-1', refIds: [] }],
  },
  promptChars: 5,
}

describe('image estimate route', () => {
  it('rejects a missing reference with its named reason before pricing', async () => {
    const response = await POST(
      request({ ...BODY, references: ['00000000-0000-4000-8000-000000000099'] }),
    )

    const body = (await response.json()) as { error: string }

    expect(response.status).toBe(400)
    expect(body.error).toBe('Reference 1 is missing. Relink or remove it.')
  })

  it('returns the price for a valid draft', async () => {
    const response = await POST(request(BODY))

    const body = (await response.json()) as {
      usd: number
      listUsd: number
      discount: number
      perImageUsd: number
    }

    expect(response.status).toBe(200)
    expect(body.usd).toBeCloseTo(body.perImageUsd)
    expect(body.discount).toBe(0)
    expect(body.listUsd).toBeCloseTo(body.usd)
  })

  it('returns the struck list price for a discounted model', async () => {
    vi.stubEnv('OPENROUTER_MOCK', '1')
    vi.stubEnv('E2E_PRICE_DISCOUNT', '0.4')

    const response = await POST(request(BODY))

    const body = (await response.json()) as {
      usd: number
      listUsd: number
      discount: number
    }

    expect(response.status).toBe(200)
    expect(body.discount).toBe(0.4)
    expect(body.listUsd).toBeGreaterThan(body.usd)
    expect(body.listUsd).toBeCloseTo(body.usd / (1 - body.discount))
  })

  it('prices an empty prompt', async () => {
    const response = await POST(request({ ...BODY, promptChars: 0 }))
    const body = (await response.json()) as { usd: number; perImageUsd: number }

    expect(response.status).toBe(200)
    expect(body.usd).toBeCloseTo(body.perImageUsd)
  })

  it('prices a FLUX 3.1 mask run from the output line', async () => {
    const response = await POST(request(FLUX_MASK_BODY))

    const body = (await response.json()) as { usd: number | null; perImageUsd: number | null }

    expect(response.status).toBe(200)
    expect(body.usd).toBeCloseTo(0.0225)
    expect(body.perImageUsd).toBeCloseTo(0.0225)
  })

  it('rejects an unknown preset', async () => {
    const response = await POST(request({ ...BODY, presetId: 'missing' }))

    expect(response.status).toBe(400)
  })

  it('clamps prompt chars to the preset limit in the quote', async () => {
    vi.spyOn(imageValidation, 'validateImageDraft').mockReturnValue([])

    const preset = imagePreset('gpt-image-2')

    const base = {
      presetId: preset.id,
      count: 1,
      aspectRatio: preset.defaultAspectRatio,
      resolution: preset.defaultResolution,
      quality: preset.defaultQuality,
      background: null,
      references: [],
      seed: null,
      promptChars: preset.promptMaxChars,
    }

    const atLimit = await POST(request(base))
    const overLimit = await POST(request({ ...base, promptChars: preset.promptMaxChars * 1000 }))

    const atBody = (await atLimit.json()) as { usd: number }
    const overBody = (await overLimit.json()) as { usd: number }

    expect(overLimit.status).toBe(200)
    expect(overBody.usd).toBeCloseTo(atBody.usd)
  })
})
