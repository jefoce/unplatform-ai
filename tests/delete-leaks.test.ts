import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { ImageRecord } from '../src/core/schemas/image-record'
import { storedRecord } from './helpers/stored-record'

vi.mock('server-only', () => {
  return {}
})

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cf-delete-leaks-'))

process.env.STORAGE_ROOT = root
delete process.env.APP_TOKEN

const { deleteGenerationFiles, saveGeneration } = await import('@/server/repos/generations')
const { deleteImageFiles, saveImage } = await import('@/server/repos/images')
const { EDITS_DIR } = await import('@/server/paths')

const MASKS = path.join(root, 'masks')

async function exists(file: string): Promise<boolean> {
  try {
    await fs.stat(file)

    return true
  } catch {
    return false
  }
}

async function writeEditStack(recordId: string): Promise<string> {
  const dir = path.join(EDITS_DIR, recordId)

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(dir, 'stack.json'), '{}')
  await fs.writeFile(path.join(dir, `${randomUUID()}-mask-0.png`), 'png')

  return dir
}

function imageRecord(maskId: string): ImageRecord {
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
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
      maskMode: { regions: [{ index: 1, maskId, refIds: [] }], transport: 'native-areas' },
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

beforeAll(async () => {
  await fs.mkdir(path.join(root, 'images'), { recursive: true })
  await fs.mkdir(path.join(root, 'videos'), { recursive: true })
  await fs.mkdir(MASKS, { recursive: true })
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('delete leaks', () => {
  it('removes the edit stack when a generation is deleted', async () => {
    const record = storedRecord(randomUUID())

    await saveGeneration(record)
    const dir = await writeEditStack(record.id)

    await deleteGenerationFiles(record.id)

    expect(await exists(dir)).toBe(false)
  })

  it('removes the edit stack and saved masks when an image is deleted', async () => {
    const maskId = randomUUID()
    const record = imageRecord(maskId)

    await saveImage(record)
    const dir = await writeEditStack(record.id)
    const mask = path.join(MASKS, `${maskId}.png`)

    await fs.writeFile(mask, 'png')

    await deleteImageFiles(record.id)

    expect(await exists(dir)).toBe(false)
    expect(await exists(mask)).toBe(false)
  })
})
