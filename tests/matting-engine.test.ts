import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { ImageRecord } from '@/core/schemas/image-record'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { modelMissingError } from '@/core/tools/tool-types'
import type * as RunLocalModule from '@/server/jobs/tool-run-local'
import type * as EditStacksModule from '@/server/repos/edit-stacks'
import type * as ImagesModule from '@/server/repos/images'
import type * as ToolsModule from '@/server/repos/tools'
import type * as EngineModule from '@/server/tools/matting/engine'
import type * as MockModule from '@/server/tools/matting/mock'
import type * as RunModule from '@/server/tools/matting/run'

import { required } from './helpers/required'

const ROOT = path.join(os.tmpdir(), `cf-matting-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const PREVIOUS_MOCK = process.env.MATTING_MOCK

process.env.STORAGE_ROOT = ROOT
process.env.MATTING_MOCK = '1'

let runModule: typeof RunModule
let runLocal: typeof RunLocalModule
let images: typeof ImagesModule
let tools: typeof ToolsModule
let stacks: typeof EditStacksModule
let engine: typeof EngineModule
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
  runLocal = await import('@/server/jobs/tool-run-local')
  images = await import('@/server/repos/images')
  tools = await import('@/server/repos/tools')
  stacks = await import('@/server/repos/edit-stacks')
  engine = await import('@/server/tools/matting/engine')
  mock = await import('@/server/tools/matting/mock')
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  process.env.MATTING_MOCK = PREVIOUS_MOCK
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('removeBackgroundImage', () => {
  it('returns a PNG alpha matte at the original size and keeps RGB', async () => {
    const card = await createCard({ width: 320, height: 200 })
    const source = path.join(ROOT, 'images', `${card.recordId}-0.png`)

    const result = await engine.removeBackgroundImage({
      source,
      edge: 'soft',
      executor: mock.mockMattingExecutor,
    })

    expect(result.width).toBe(320)
    expect(result.height).toBe(200)

    const original = await sharp(source).removeAlpha().raw().toBuffer()

    const decoded = await sharp(result.data)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    expect(decoded.info.channels).toBe(4)
    expect(decoded.info.width).toBe(320)
    expect(decoded.info.height).toBe(200)

    for (const pixel of [0, 160, 319]) {
      const sourceIndex = pixel * 3
      const targetIndex = pixel * 4

      expect(decoded.data[targetIndex]).toBe(original[sourceIndex])
      expect(decoded.data[targetIndex + 1]).toBe(original[sourceIndex + 1])
      expect(decoded.data[targetIndex + 2]).toBe(original[sourceIndex + 2])
    }

    const alphas = Array.from({ length: 320 * 200 }, (_, index) => {
      return decoded.data[index * 4 + 3] ?? 0
    })

    expect(
      alphas.some((value) => {
        return value > 0 && value < 255
      }),
    ).toBe(true)
  })

  it('produces binary alpha in the hard edge mode', async () => {
    const card = await createCard({ width: 96, height: 64 })
    const source = path.join(ROOT, 'images', `${card.recordId}-0.png`)

    const result = await engine.removeBackgroundImage({
      source,
      edge: 'hard',
      executor: mock.mockMattingExecutor,
    })

    const decoded = await sharp(result.data).ensureAlpha().raw().toBuffer()
    const allowed = new Set([0, 255])

    for (let index = 3; index < decoded.length; index += 4) {
      expect(allowed.has(decoded[index] ?? 0)).toBe(true)
    }
  })
})

describe('runRemoveBackgroundTool', () => {
  it('appends an alpha version and updates the record summary', async () => {
    const card = await createCard({ width: 128, height: 96 })
    const toolId = randomUUID()

    await tools.saveTool(toolRecord({ toolId, ...card, edge: 'soft' }))

    await runLocal.runLocalTool(toolId, new AbortController().signal)

    const saved = required(await tools.getTool(toolId), 'tool')
    const stack = required(await stacks.readEditStack(card.recordId), 'stack')
    const record = required(await images.getImage(card.recordId), 'record')
    const version = required(stack.versions.at(-1), 'version')
    const output = required(saved.outputs[0], 'output')
    const edits = required(record.edits, 'edits')

    expect(saved.status).toBe('completed')
    expect(saved.outputs).toHaveLength(1)
    expect(output.role).toBe('primary')

    expect(version.hasAlpha).toBe(true)
    expect(version.label).toBe('Remove background')
    expect(edits.count).toBe(2)
    expect(edits.hasAlpha).toBe(true)

    const metadata = await sharp(output.file).metadata()
    const maskRef = required(version.masks?.[0], 'mask')
    const maskFile = await fs.stat(path.join(ROOT, maskRef))

    expect(metadata.hasAlpha).toBe(true)
    expect(maskFile.isFile()).toBe(true)
  })

  it('branches from the selected version', async () => {
    const card = await createCard({ width: 80, height: 80 })
    const firstTool = randomUUID()

    await tools.saveTool(toolRecord({ toolId: firstTool, ...card, edge: 'soft' }))
    await runLocal.runLocalTool(firstTool, new AbortController().signal)

    const firstStack = required(await stacks.readEditStack(card.recordId), 'stack')
    const selected = required(firstStack.versions.at(-1), 'version')
    const secondTool = randomUUID()

    await tools.saveTool(
      toolRecord({ toolId: secondTool, ...card, outputId: selected.id, edge: 'hard' }),
    )

    await runLocal.runLocalTool(secondTool, new AbortController().signal)

    const secondStack = required(await stacks.readEditStack(card.recordId), 'stack')
    const appended = required(secondStack.versions.at(-1), 'version')

    expect(appended.parentId).toBe(selected.id)
  })

  it('fails the record with model_missing when the pack is absent', async () => {
    const card = await createCard({ width: 64, height: 64 })
    const toolId = randomUUID()
    const run = runModule.runRemoveBackgroundTool

    process.env.MATTING_MOCK = '0'
    await tools.saveTool(toolRecord({ toolId, ...card, edge: 'soft' }))

    await expect(run({ id: toolId })).rejects.toThrow(modelMissingError('u2net'))

    const saved = await tools.getTool(toolId)

    expect(saved?.error).toMatchObject({ code: 'model_missing' })

    process.env.MATTING_MOCK = '1'
  })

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
