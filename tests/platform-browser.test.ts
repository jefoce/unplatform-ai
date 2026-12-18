// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { GenerationRecord } from '../src/core/schemas/generation-record'

vi.mock('@/lib/api/system', () => {
  return {
    chooseFiles: vi.fn(),
    chooseFolder: vi.fn(),
    fetchSystemCapabilities: vi.fn(),
  }
})

const record = (id: string): GenerationRecord => {
  return {
    id,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    provider: 'openrouter',
    input: {
      presetId: 'seedance-2.0',
      tab: 'references',
      prompt: 'A cat',
      audio: true,
      duration: 4,
      aspectRatio: '16:9',
      resolution: '1080p',
      quality: null,
      frames: { start: null, end: null },
      references: [],
      seed: null,
    },
    preset: { id: 'seedance-2.0', title: 'Seedance', slug: 'seedance' },
    inputsSnapshot: {},
    seedUsed: 1,
    favorite: false,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      pricePerSec: 0,
      priceSource: 'mock',
      estimatedUsd: 0,
      actualUsd: 0,
      isByok: false,
      billed: true,
    },
    output: { video: `${id}.mp4` },
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('browser third-party licenses', () => {
  it('opens the committed license text on GitHub', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => {
      return null
    })

    const { browserPlatform } = await import('@/lib/platform/browser')

    await browserPlatform.openThirdPartyLicenses()

    expect(open).toHaveBeenCalledWith(
      'https://github.com/jefoce/unplatform-ai/raw/HEAD/THIRD_PARTY_LICENSES.txt',
      '_blank',
      'noopener',
    )
  })
})

describe('browser saveVideo', () => {
  it('starts one download and reports it saved', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { browserPlatform } = await import('@/lib/platform/browser')

    await expect(browserPlatform.saveVideo(record('a'))).resolves.toBe(true)
    expect(click).toHaveBeenCalledTimes(1)
  })
})

describe('browser saveImages', () => {
  it('starts one download per saved image', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { browserPlatform } = await import('@/lib/platform/browser')

    const result = await browserPlatform.saveImages([
      {
        recordId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        outputId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        file: 'a.png',
        name: 'wan-3-0',
      },
    ])

    expect(result).toEqual({ saved: 1, skipped: 0, duplicates: 0 })
    expect(click).toHaveBeenCalledTimes(1)
  })
})
