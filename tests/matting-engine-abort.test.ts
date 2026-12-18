import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { ImageRecord } from '@/core/schemas/image-record'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type * as ImagesModule from '@/server/repos/images'
import type * as ToolsModule from '@/server/repos/tools'
import type * as MockModule from '@/server/tools/matting/mock'
import type * as RunModule from '@/server/tools/matting/run'

const ROOT = path.join(os.tmpdir(), `cf-matting-abort-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const PREVIOUS_MOCK = process.env.MATTING_MOCK

process.env.STORAGE_ROOT = ROOT
process.env.MATTING_MOCK = '1'

let runModule: typeof RunModule
let images: typeof ImagesModule
let tools: typeof ToolsModule
let mock: typeof MockModule

interface ImageRecordParams {
  recordId: string
  outputId: string
  file: string
  width: number
  height: number
}

interface ToolRecordParams {
  toolId: string
  recordId: string
  outputId: string | undefined
  edge: 'soft' | 'hard'
}

function imageRecord(params: ImageRecordParams): ImageRecord {
  const { recordId, outputId, file, width, height } = params
  const now = new Date().toISOString()

  return {
    id: recordId,
    createdAt: now,
    updatedAt: now,
    status: 'completed',
    provider: 'openrouter',
    preset: { id: 'mock', title: 'Mock', slug: 'mock' },
    input: {
      presetId: 'mock',
      prompt: 'a blue sky',
      count: 1,
      aspectRatio: '16:10',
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
        width,
        height,
        bytes: 0,
        favorite: false,
        seed: null,
        hasAlpha: false,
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
  }
}

function toolRecord(params: ToolRecordParams): ToolRecord {
  const { toolId, recordId, outputId, edge } = params
  const now = new Date().toISOString()

  return {
    id: toolId,
    createdAt: now,
    updatedAt: now,
    role: 'remove_background',
    engine: 'builtin',
    source: { recordKind: 'image', recordId, outputId },
    inputs: { edge },
    status: 'running',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

interface CardParams {
  width: number
  height: number
}

async function createCard(params: CardParams): Promise<{ recordId: string; outputId: string }> {
  const { width, height } = params
  const recordId = randomUUID()
  const outputId = randomUUID()
  const file = `${recordId}-0.png`
  const source = path.join(ROOT, 'images', file)

  await fs.mkdir(path.join(ROOT, 'images'), { recursive: true })

  await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 32, g: 96, b: 208, alpha: 1 },
    },
  })
    .png()
    .toFile(source)

  await images.saveImage(imageRecord({ recordId, outputId, file, width, height }))

  return { recordId, outputId }
}

beforeAll(async () => {
  await Promise.all([
    fs.mkdir(ROOT, { recursive: true }),
    fs.mkdir(path.join(ROOT, 'images'), { recursive: true }),
  ])

  runModule = await import('@/server/tools/matting/run')
  images = await import('@/server/repos/images')
  tools = await import('@/server/repos/tools')
  mock = await import('@/server/tools/matting/mock')
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  process.env.MATTING_MOCK = PREVIOUS_MOCK
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('runRemoveBackgroundTool', () => {
  it('passes the run signal to the matting executor so cancel aborts inference', async () => {
    const card = await createCard({ width: 64, height: 64 })
    const toolId = randomUUID()
    const controller = new AbortController()
    const runMask = vi.spyOn(mock.mockMattingExecutor, 'runMask')
    let seen: AbortSignal | undefined

    runMask.mockImplementation(async (input, params) => {
      seen = params?.signal
      controller.abort()

      return mock.mockMask(input)
    })

    try {
      await tools.saveTool(toolRecord({ toolId, ...card, edge: 'soft' }))

      await expect(
        runModule.runRemoveBackgroundTool({ id: toolId, signal: controller.signal }),
      ).rejects.toBeDefined()

      expect(seen).toBe(controller.signal)
      expect(seen?.aborted).toBe(true)
    } finally {
      runMask.mockRestore()
    }
  })
})
