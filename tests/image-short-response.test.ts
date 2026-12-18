import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import sharp from '@/server/media/sharp'
import type { ImageGenerateParams, ImageProvider, ImageResultItem } from '@/server/providers/types'

import type { ImageGenerationInput, ImageRecord } from '../src/core/schemas/image-record'

const PATHS = await vi.hoisted(async () => {
  const syncFs = await import('node:fs')
  const syncOs = await import('node:os')
  const syncPath = await import('node:path')

  const root = syncPath.join(
    syncOs.tmpdir(),
    `cf-image-short-response-${process.pid}-${Date.now()}`,
  )

  syncFs.mkdirSync(root, { recursive: true })
  syncFs.copyFileSync('tests/fixtures/matting/subject-320.png', syncPath.join(root, 'fixture.png'))

  syncFs.writeFileSync(
    syncPath.join(root, 'fixtures.json'),
    JSON.stringify({
      version: 1,
      settings: { secrets: {} },
      generations: [
        {
          kind: 'image',
          match: { presetId: 'gpt-image-2', prompt: 'one fixture' },
          output: { images: ['fixture.png'] },
          timeline: { pendingMs: 0, runningMs: 0 },
        },
      ],
      tools: [],
      customEndpoint: {
        badge: 'DEMO',
        title: 'Demo',
        models: [{ kind: 'image', presetId: 'sdxl-image', title: 'SDXL Demo' }],
        runs: [],
      },
    }),
  )

  process.env.STORAGE_ROOT = root
  process.env.DEMO_FIXTURES = syncPath.join(root, 'fixtures.json')

  return { root }
})

const ROOT = PATHS.root
const IMAGES = path.join(ROOT, 'images')
const FIXTURE = path.join(ROOT, 'fixture.png')

const control = vi.hoisted(() => {
  return {
    generate: vi.fn<(params: unknown) => Promise<unknown>>(),
  }
})

vi.mock('@/server/secrets', () => {
  return { secretsReady: async () => {} }
})

vi.mock('@/server/services/model-catalog', async () => {
  const { findImagePreset } = await import('@/core/presets/image')

  return {
    findImagePresetAny: async (presetId: string) => {
      return findImagePreset(presetId)
    },
  }
})

vi.mock('@/server/providers/registry', () => {
  return {
    getImageProvider: () => {
      return {
        id: 'openrouter',
        isConfigured: () => {
          return true
        },
        generate: control.generate,
        listModels: async () => {
          return { models: [], isFresh: true }
        },
        testConnection: async () => {
          return { ok: true }
        },
      }
    },
  }
})

interface ImagesModule {
  saveImage: (record: ImageRecord) => Promise<ImageRecord>
  getImage: (id: string) => Promise<ImageRecord | null>
}

interface RunModule {
  runImageSubmit: (id: string, signal?: AbortSignal) => Promise<'done' | 'requeue'>
}

let repo: ImagesModule
let runner: RunModule
let item: ImageResultItem
let mockProvider: ImageProvider

const INPUT: ImageGenerationInput = {
  presetId: 'gpt-image-2',
  prompt: 'one fixture',
  count: 3,
  aspectRatio: '1:1',
  resolution: null,
  quality: null,
  background: null,
  references: [],
  seed: null,
}

beforeAll(async () => {
  const png = await sharp({
    create: { width: 4, height: 4, channels: 3, background: '#00ff88' },
  })
    .png()
    .toBuffer()

  item = { b64: png.toString('base64'), mediaType: 'image/png' }
  repo = await import('@/server/repos/images')
  runner = await import('@/server/jobs/image-run')

  mockProvider = await import('@/server/providers/mock/images').then((module) => {
    return module.createMockImageProvider()
  })
})

beforeEach(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
  await fs.mkdir(IMAGES, { recursive: true })
  await fs.copyFile('tests/fixtures/matting/subject-320.png', FIXTURE)
  await repo.saveImage(record())

  control.generate.mockReset()
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

function record(): ImageRecord {
  const now = '2026-01-01T00:00:00.000Z'

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    status: 'submitting',
    provider: 'openrouter',
    preset: { id: 'gpt-image-2', title: 'GPT Image 2', slug: 'openai' },
    input: INPUT,
    submit: { stage: 'grace', notBefore: '2020-01-01T00:00:00.000Z' },
    outputs: Array.from({ length: INPUT.count }, (_, index) => {
      return { id: randomUUID(), index, status: 'pending' as const }
    }),
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: null,
      priceSource: 'mock',
      billed: null,
    },
  }
}

const SHORT_REASON = 'The provider returned 1 of 3 images'

describe('a provider that returns fewer images than planned', () => {
  it('completes the record and marks the missing slots failed', async () => {
    control.generate.mockResolvedValue({ items: [item], costUsd: 0.01 })

    const saved = await repo.saveImage(record())

    await runner.runImageSubmit(saved.id)

    const stored = await repo.getImage(saved.id)
    const outputs = stored?.outputs ?? []

    const failed = outputs.filter((output) => {
      return output.status === 'failed'
    })

    expect(stored?.status).toBe('partial')
    expect(outputs).toHaveLength(3)

    expect(
      outputs.filter((output) => {
        return output.status === 'saved'
      }),
    ).toHaveLength(1)

    expect(failed).toHaveLength(2)

    expect(
      failed.map((output) => {
        return output.status === 'failed' ? output.error : null
      }),
    ).toEqual([SHORT_REASON, SHORT_REASON])
  })

  it('completes when the mock fixture has one image', async () => {
    control.generate.mockImplementation(async (params: unknown) => {
      return mockProvider.generate(params as ImageGenerateParams)
    })

    const saved = await repo.saveImage(record())

    await runner.runImageSubmit(saved.id)

    const stored = await repo.getImage(saved.id)

    expect(stored?.status).toBe('partial')

    expect(
      stored?.outputs.filter((output) => {
        return output.status === 'saved'
      }),
    ).toHaveLength(1)
  })
})
