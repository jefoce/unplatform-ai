import { createHash } from 'node:crypto'

import { describe, expect, it, vi } from 'vitest'

import type { ImageResultItem } from '@/server/providers/types'

import { imagePreset } from './helpers/image-presets'

await vi.hoisted(async () => {
  const fs = await import('node:fs')
  const os = await import('node:os')
  const path = await import('node:path')

  const dir = path.join(os.tmpdir(), `cf-image-offset-${process.pid}-${Date.now()}`)
  const fixtures = path.join(dir, 'fixtures.json')
  const images = ['a.png', 'b.png', 'c.png']

  const sources = [
    'tests/fixtures/matting/subject-320.png',
    'tests/fixtures/matting/subject-1024.png',
    'tests/fixtures/media/sample.png',
  ]

  fs.mkdirSync(dir, { recursive: true })

  for (const [index, source] of sources.entries()) {
    fs.copyFileSync(source, path.join(dir, images[index] as string))
  }

  fs.writeFileSync(
    fixtures,
    JSON.stringify({
      version: 1,
      settings: { secrets: {} },
      generations: [
        {
          kind: 'image',
          match: { presetId: 'gemini-3.1-flash-image', prompt: 'three fixtures' },
          output: { images },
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
            match: { presetId: 'sdxl-image', prompt: 'three fixtures' },
            output: { images },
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
  prompt: 'three fixtures',
  count: 1,
  aspectRatio: '1:1' as const,
  resolution: '1K' as const,
  quality: null,
  background: null,
  references: [],
  seed: null,
}

function firstItem(items: readonly ImageResultItem[]): ImageResultItem {
  const [first] = items

  if (first === undefined) {
    throw new Error('Expected an image item')
  }

  return first
}

function hashOf(item: ImageResultItem): string {
  if (!('b64' in item)) {
    throw new Error('Expected an image item')
  }

  return createHash('sha256').update(item.b64).digest('hex')
}

describe('mock fixture offset', () => {
  it('returns the fixture image at the call offset', async () => {
    const provider = createMockImageProvider()

    const items: ImageResultItem[] = []

    for (const start of [0, 1, 2]) {
      const result = await provider.generate({
        preset: GEMINI,
        input: INPUT,
        references: [],
        start,
      })

      items.push(firstItem(result.items))
    }

    const hashes = items.map(hashOf)

    expect(new Set(hashes).size).toBe(3)
  })

  it('returns the custom fixture image at the call offset', async () => {
    const provider = createCustomMockImageProvider({ instanceId: 'mock-ready' })

    const items: ImageResultItem[] = []

    for (const start of [0, 1, 2]) {
      const result = await provider.generate({
        preset: CUSTOM,
        input: { ...INPUT, presetId: CUSTOM.id },
        references: [],
        start,
      })

      items.push(firstItem(result.items))
    }

    const hashes = items.map(hashOf)

    expect(new Set(hashes).size).toBe(3)
  })
})
