import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it, vi } from 'vitest'

const sharpMock = vi.hoisted(() => {
  return Object.assign(
    () => {
      return {
        metadata: () => {
          return Promise.reject(new Error('main sharp metadata called'))
        },
      }
    },
    {
      cache: () => {},
      concurrency: () => {},
    },
  )
})

vi.mock('sharp', () => {
  return { default: sharpMock }
})

const ROOT = path.join(os.tmpdir(), `cf-source-meta-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT

  await fs.rm(ROOT, { recursive: true, force: true })
})

interface Card {
  recordId: string
  outputId: string
}

async function createCard(): Promise<Card> {
  const { saveImage } = await import('@/server/repos/images')
  const recordId = randomUUID()
  const outputId = randomUUID()
  const file = `${recordId}-0.png`

  await fs.mkdir(path.join(ROOT, 'images'), { recursive: true })
  await fs.writeFile(path.join(ROOT, 'images', file), Buffer.from([0x89, 0x50, 0x4e, 0x47]))

  await saveImage({
    id: recordId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'mock', title: 'Mock', slug: 'mock' },
    input: {
      presetId: 'mock',
      prompt: 'a plain card',
      count: 1,
      aspectRatio: '2:1',
      resolution: null,
      quality: null,
      background: null,
      references: [],
      seed: null,
    },
    outputs: [
      {
        id: outputId,
        index: 0,
        status: 'saved',
        file,
        mediaType: 'image/png',
        width: 48,
        height: 32,
        bytes: 4,
        hasAlpha: true,
        favorite: false,
        seed: null,
      },
    ],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: 0,
      priceSource: 'mock',
      billed: true,
    },
  })

  return { recordId, outputId }
}

describe('source metadata', () => {
  it('reads the saved output alpha from the record, not from a main sharp probe', async () => {
    const source = await import('@/server/tools/source')
    const card = await createCard()

    const resolved = await source.resolveSource(
      { recordKind: 'image', recordId: card.recordId, outputId: card.outputId },
      'Test',
    )

    expect(resolved.hasAlpha).toBe(true)
    expect(resolved.width).toBe(48)
    expect(resolved.height).toBe(32)
  })

  it('reads a real source file in the child process', async () => {
    const source = await import('@/server/tools/onnx/source-meta')
    const file = path.join(process.cwd(), 'tests/fixtures/sam2/segment-1360x768.png')

    const meta = await source.probeSourceMeta(file)

    expect(meta.width).toBe(1360)
    expect(meta.height).toBe(768)
  })
})
