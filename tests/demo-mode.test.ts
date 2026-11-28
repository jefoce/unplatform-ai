import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'

import { IMAGE_PRESETS } from '../src/core/presets/image'
import { DEMO_FIXTURES, DemoFixturesSchema } from '../src/core/schemas/demo-fixtures'

process.env.DEMO = '1'

const { customMockInstances } = await import('../src/server/providers/mock/custom-mock')
const { customMockCatalog } = await import('../src/server/providers/mock/custom-models')
const { createCustomMockImageProvider } = await import('../src/server/providers/mock/custom-image')
const { createCustomMockVideoProvider } = await import('../src/server/providers/mock/custom-video')

const FIXTURES_DIR = path.join(process.cwd(), 'src/server/demo/fixtures')

afterAll(() => {
  delete process.env.DEMO
  delete process.env.OPENROUTER_API_KEY
})

describe('demo fixtures', () => {
  it('lists one fixture for each media kind', () => {
    const fixtures = DemoFixturesSchema.parse(DEMO_FIXTURES)

    const kinds = fixtures.map((fixture) => {
      return fixture.kind
    })

    expect(kinds.sort()).toEqual(['image', 'video'])
  })

  it('points every fixture at a file that exists', async () => {
    for (const fixture of DEMO_FIXTURES) {
      const file = path.join(FIXTURES_DIR, fixture.result)

      await expect(fs.access(file)).resolves.toBeUndefined()
    }
  })
})

describe('demo provider', () => {
  it('serves one ComfyUI row with one model per kind', () => {
    const instances = customMockInstances()
    const catalog = customMockCatalog({ scenario: 'ready' })

    expect(instances).toHaveLength(1)
    expect(instances[0]?.id).toBe('demo-comfy')
    expect(catalog.video).toHaveLength(1)
    expect(catalog.image).toHaveLength(1)
    expect(catalog.isReachable).toBe(true)
  })

  it('returns the image fixture from the image adapter', async () => {
    const provider = createCustomMockImageProvider({ instanceId: 'demo-comfy' })
    const preset = IMAGE_PRESETS[0]

    const result = await provider.generate({
      preset,
      input: {
        presetId: preset.id,
        prompt: 'Demo fixture',
        count: 1,
        aspectRatio: '1:1',
        resolution: null,
        quality: null,
        background: null,
        references: [],
        seed: null,
      },
      references: [],
    })

    const [item] = result.items

    if (!item || !('b64' in item)) {
      throw new Error('demo image has no fixture')
    }

    const metadata = await sharp(Buffer.from(item.b64, 'base64')).metadata()

    expect(metadata.format).toBe('png')
    expect(metadata.width).toBe(512)
    expect(metadata.height).toBe(512)
  })

  it('returns the video fixture from the video adapter', async () => {
    const provider = createCustomMockVideoProvider({ instanceId: 'demo-comfy' })

    const response = await provider.fetchContent({
      job: { jobId: 'demo', submittedAt: new Date(0).toISOString() },
      index: 0,
      fallback: null,
    })

    const bytes = Buffer.from(await response.arrayBuffer())

    expect(response.headers.get('content-type')).toBe('video/mp4')
    expect(bytes.subarray(4, 8).toString()).toBe('ftyp')
  })
})

describe('demo key guard', () => {
  it('does not read a real key in demo mode', async () => {
    process.env.OPENROUTER_API_KEY = 'sk-demo-should-not-load'

    const { __resetSecretsForTests, getSecret, secretsReady } =
      await import('../src/server/secrets')

    __resetSecretsForTests()
    await secretsReady()

    expect(getSecret('OPENROUTER_API_KEY')).toBeNull()
  })
})
