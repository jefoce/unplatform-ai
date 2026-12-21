import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { imagePreset } from './helpers/image-presets'

process.env.STORAGE_ROOT = path.join(
  os.tmpdir(),
  `cf-custom-mock-fixture-${process.pid}-${Date.now()}`,
)

const { createCustomMockImageProvider } = await import('@/server/providers/mock/custom-image')

const GEMINI = imagePreset('gemini-3.1-flash-image')
const CUSTOM = { ...GEMINI, id: 'custom.mock.sdxl-image', title: 'SDXL Demo', maxN: 3 }
const FIXTURE = 'tests/fixtures/engines/gray.jpg'

const INPUT = {
  presetId: CUSTOM.id,
  prompt: 'custom mock fixture',
  count: 1,
  aspectRatio: '1:1' as const,
  resolution: '1K' as const,
  quality: null,
  background: null,
  references: [],
  seed: null,
}

describe('custom mock image fixture', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('returns the e2e fixture image when the fixture env is set', async () => {
    vi.stubEnv('E2E', '1')
    vi.stubEnv('E2E_MOCK_IMAGE_FIXTURE', FIXTURE)

    const provider = createCustomMockImageProvider({ instanceId: 'mock-ready' })

    const result = await provider.generate({
      preset: CUSTOM,
      input: INPUT,
      references: [],
      start: 0,
    })

    const [first] = result.items

    if (first === undefined || !('b64' in first)) {
      throw new Error('Expected an image item')
    }

    expect(first.b64).toBe(fs.readFileSync(FIXTURE).toString('base64'))
    expect(first.mediaType).toBe('image/jpeg')
  })
})
