import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CallOutcome } from '@/server/jobs/image-calls'
import type { ImageResultItem } from '@/server/providers/types'

import type { ImageRecord } from '../src/core/schemas/image-record'

const ROOT = path.join(os.tmpdir(), `cf-image-composite-throw-${process.pid}-${Date.now()}`)
const IMAGES = path.join(ROOT, 'images')
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

vi.mock('@/server/jobs/image-mask-composite', () => {
  return {
    maskComposite: async () => {
      throw new Error('composite exploded')
    },
  }
})

interface ImagesRepo {
  saveImage: (record: ImageRecord) => Promise<ImageRecord>
  getImage: (id: string) => Promise<ImageRecord | null>
  listImages: () => Promise<ImageRecord[]>
}

interface OutputsModule {
  saveOutcome: (params: {
    record: ImageRecord
    outcome: CallOutcome
    resolved: CallOutcome[]
  }) => Promise<void>
  finishImage: (params: { id: string; resolved: CallOutcome[] }) => Promise<void>
}

let repo: ImagesRepo
let outputs: OutputsModule
let pngBytes = Buffer.from('')

beforeAll(async () => {
  const sharp = (await import('@/server/media/sharp')).default

  pngBytes = await sharp({
    create: { width: 4, height: 4, channels: 3, background: '#44aa66' },
  })
    .png()
    .toBuffer()

  repo = await import('@/server/repos/images')
  outputs = await import('@/server/jobs/image-outputs')
})

beforeEach(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
  await fs.mkdir(IMAGES, { recursive: true })
  await repo.listImages()
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT

    return
  }

  process.env.STORAGE_ROOT = PREVIOUS_ROOT
})

function record(): ImageRecord {
  return {
    id: randomUUID(),
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'saving',
    provider: 'openrouter',
    preset: { id: 'gemini-3.1-flash-image', title: 'Nano Banana 2', slug: 'gemini' },
    input: {
      presetId: 'gemini-3.1-flash-image',
      prompt: 'a cat',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [{ id: randomUUID(), index: 0, status: 'pending' }],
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

function outcome(): CallOutcome {
  const item: ImageResultItem = { b64: pngBytes.toString('base64'), mediaType: 'image/png' }

  return {
    start: 0,
    count: 1,
    items: [item],
    costUsd: 0.01,
    error: null,
    isUncertain: false,
  }
}

describe('image composite throw', () => {
  it('turns a composite throw into a failed output with its message', async () => {
    const saved = await repo.saveImage(record())
    const resolved = outcome()

    await outputs.saveOutcome({ record: saved, outcome: resolved, resolved: [resolved] })
    await outputs.finishImage({ id: saved.id, resolved: [resolved] })

    const stored = await repo.getImage(saved.id)
    const [output] = stored?.outputs ?? []

    expect(stored?.status).toBe('failed')
    expect(output).toMatchObject({ status: 'failed', error: 'composite exploded' })
  })
})
