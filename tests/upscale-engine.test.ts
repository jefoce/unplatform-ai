import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { EditStack } from '@/core/schemas/edit-stack'
import type { ImageRecord } from '@/core/schemas/image-record'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type * as RunOutputsModule from '@/server/jobs/tool-run-store'
import type * as EditStacksModule from '@/server/repos/edit-stacks'
import type * as ImagesModule from '@/server/repos/images'
import type * as ToolsModule from '@/server/repos/tools'
import type * as RunModule from '@/server/tools/upscale/run'

const ROOT = path.join(os.tmpdir(), `cf-upscale-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const PREVIOUS_MOCK = process.env.UPSCALE_MOCK

process.env.STORAGE_ROOT = ROOT
process.env.UPSCALE_MOCK = '1'

let runOutputs: typeof RunOutputsModule
let runModule: typeof RunModule
let images: typeof ImagesModule
let tools: typeof ToolsModule
let stacks: typeof EditStacksModule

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
  outputId: string
  scale: 2 | 4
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
      prompt: 'a red square',
      count: 1,
      aspectRatio: '1:1',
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
  const { toolId, recordId, outputId, scale } = params
  const now = new Date().toISOString()

  return {
    id: toolId,
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId, outputId },
    inputs: { scale },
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
      background: { r: 255, g: 0, b: 0, alpha: 0.5 },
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

  runOutputs = await import('@/server/jobs/tool-run-store')
  runModule = await import('@/server/tools/upscale/run')
  images = await import('@/server/repos/images')
  tools = await import('@/server/repos/tools')
  stacks = await import('@/server/repos/edit-stacks')
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT

  if (isNil(PREVIOUS_MOCK)) {
    delete process.env.UPSCALE_MOCK
  } else {
    process.env.UPSCALE_MOCK = PREVIOUS_MOCK
  }

  await fs.rm(ROOT, { recursive: true, force: true })
})

async function readStack(recordId: string): Promise<EditStack> {
  const stack = await stacks.readEditStack(recordId)

  if (isNil(stack)) {
    throw new Error('Missing edit stack')
  }

  return stack
}

describe('runUpscaleTool', () => {
  it('writes an upscaled version file', async () => {
    const card = await createCard({ width: 120, height: 80 })
    const toolId = randomUUID()

    await tools.saveTool(toolRecord({ ...card, toolId, scale: 2 }))

    const outputs = await runModule.runUpscaleTool({ id: toolId })
    const output = outputs[0]

    if (isNil(output) || !('data' in output)) {
      throw new Error('Missing upscale output')
    }

    const metadata = await sharp(Buffer.from(output.data)).metadata()

    expect(outputs).toHaveLength(1)
    expect(metadata.width).toBe(240)
    expect(metadata.height).toBe(160)
  })

  it('appends the version to the stack', async () => {
    const card = await createCard({ width: 120, height: 80 })
    const toolId = randomUUID()

    const tool = toolRecord({ ...card, toolId, scale: 2 })

    await tools.saveTool(tool)

    const outputs = await runModule.runUpscaleTool({ id: toolId })

    await runOutputs.writeRunOutputs({
      record: tool,
      outputs,
      signal: new AbortController().signal,
    })

    const stack = await readStack(card.recordId)
    const root = stack.versions[0]
    const cover = stack.versions[1]
    const record = await images.loadImage(card.recordId)

    if (isNil(root) || isNil(cover)) {
      throw new Error('Missing stack versions')
    }

    expect(stack.versions).toHaveLength(2)
    expect(record?.edits?.count).toBe(2)
    expect(root.label).toBe('Original')
    expect(stack.coverId).toBe(cover.id)
    expect(cover.parentId).toBe(root.id)
    expect(cover.toolId).toBe(toolId)
    expect(cover.label).toBe('Upscale 2x')
  })
})

describe('runUpscaleTool cover chain', () => {
  it('sets the previous cover as parent of the next version', async () => {
    const card = await createCard({ width: 60, height: 40 })
    const firstId = randomUUID()
    const secondId = randomUUID()

    const firstTool = toolRecord({ ...card, toolId: firstId, scale: 2 })

    await tools.saveTool(firstTool)

    const firstOutputs = await runModule.runUpscaleTool({ id: firstId })

    await runOutputs.writeRunOutputs({
      record: firstTool,
      outputs: firstOutputs,
      signal: new AbortController().signal,
    })

    const firstStack = await readStack(card.recordId)
    const firstCover = firstStack.coverId
    const secondTool = toolRecord({ ...card, toolId: secondId, scale: 4 })

    await tools.saveTool(secondTool)

    const secondOutputs = await runModule.runUpscaleTool({ id: secondId })

    await runOutputs.writeRunOutputs({
      record: secondTool,
      outputs: secondOutputs,
      signal: new AbortController().signal,
    })

    const secondStack = await readStack(card.recordId)
    const cover = secondStack.versions.at(-1)

    if (isNil(cover)) {
      throw new Error('Missing stack version')
    }

    expect(secondStack.versions).toHaveLength(3)
    expect(cover.parentId).toBe(firstCover)
    expect(secondStack.coverId).toBe(cover.id)
    expect(cover.label).toBe('Upscale 4x')
  })

  it('fails the record with model_missing when the model is not installed', async () => {
    const card = await createCard({ width: 60, height: 40 })
    const toolId = randomUUID()
    const run = runModule.runUpscaleTool

    process.env.UPSCALE_MOCK = '0'
    await tools.saveTool(toolRecord({ ...card, toolId, scale: 2 }))

    await expect(run({ id: toolId })).rejects.toThrow('model_missing:realesr-x4v3')

    const saved = await tools.getTool(toolId)

    expect(saved?.error).toMatchObject({ code: 'model_missing' })
  })
})
