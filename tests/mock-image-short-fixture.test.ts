import { describe, expect, it, vi } from 'vitest'

import { imagePreset } from './helpers/image-presets'

await vi.hoisted(async () => {
  const fs = await import('node:fs')
  const os = await import('node:os')
  const path = await import('node:path')

  const dir = path.join(os.tmpdir(), `cf-image-short-${process.pid}-${Date.now()}`)
  const fixtures = path.join(dir, 'fixtures.json')

  fs.mkdirSync(dir, { recursive: true })
  fs.copyFileSync('tests/fixtures/matting/subject-320.png', path.join(dir, 'one.png'))

  fs.writeFileSync(
    fixtures,
    JSON.stringify({
      version: 1,
      settings: { secrets: {} },
      generations: [
        {
          kind: 'image',
          match: { presetId: 'gemini-3.1-flash-image', prompt: 'one fixture' },
          output: { images: ['one.png'] },
          timeline: { pendingMs: 0, runningMs: 0 },
        },
      ],
      tools: [],
      customEndpoint: {
        badge: 'DEMO',
        title: 'Demo',
        models: [{ kind: 'image', presetId: 'sdxl-image', title: 'SDXL Demo' }],
        runs: [
          {
            match: { presetId: 'sdxl-image', prompt: 'one fixture' },
            output: { images: ['one.png'] },
            timeline: { pendingMs: 0, runningMs: 0 },
          },
        ],
      },
    }),
  )

  process.env.DEMO_FIXTURES = fixtures
  process.env.STORAGE_ROOT = dir
})

const { createMockImageProvider } = await import('@/server/providers/mock/images')
const { createCustomMockImageProvider } = await import('@/server/providers/mock/custom-image')

const GEMINI = imagePreset('gemini-3.1-flash-image')
const CUSTOM = { ...GEMINI, id: 'custom.mock.sdxl-image', title: 'SDXL Demo', maxN: 3 }

const INPUT = {
  presetId: GEMINI.id,
  prompt: 'one fixture',
  count: 3,
  aspectRatio: '1:1' as const,
  resolution: '1K' as const,
  quality: null,
  background: null,
  references: [],
  seed: null,
}

describe('mock fixture shorter than the count', () => {
  it('returns one image when the openrouter fixture has one', async () => {
    const result = await createMockImageProvider().generate({
      preset: GEMINI,
      input: INPUT,
      references: [],
      start: 0,
    })

    expect(result.items).toHaveLength(1)
  })

  it('returns one image when the custom fixture has one', async () => {
    const provider = createCustomMockImageProvider({ instanceId: 'mock-ready' })

    const result = await provider.generate({
      preset: CUSTOM,
      input: { ...INPUT, presetId: CUSTOM.id },
      references: [],
      start: 0,
    })

    expect(result.items).toHaveLength(1)
  })
})
