import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Worker } from 'node:worker_threads'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { type ImageRecord, ImageRecordSchema } from '@/core/schemas/image-record'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolInputs } from '@/core/tools/tool-inputs'
import type { ToolRole } from '@/core/tools/tool-types'
import type * as ToolOutputFilesModule from '@/server/jobs/tool-output-files'
import type * as RunLocalModule from '@/server/jobs/tool-run-local'
import type * as ImagesModule from '@/server/repos/images'
import type * as ToolsModule from '@/server/repos/tools'
import type * as RealEsrModule from '@/server/tools/upscale/realesr'

import { adaptWorker } from './stubs/engine-worker'

const ROOT = path.join(os.tmpdir(), `cf-tools-runner-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const PREVIOUS_MOCK = process.env.UPSCALE_MOCK
const PREVIOUS_RESTORE_MOCK = process.env.RESTORE_MOCK

process.env.STORAGE_ROOT = ROOT
process.env.UPSCALE_MOCK = '1'
process.env.RESTORE_MOCK = '1'

let runLocalTool: typeof RunLocalModule.runLocalTool
let images: typeof ImagesModule
let tools: typeof ToolsModule
let createRealEsrExecutor: typeof RealEsrModule.createRealEsrExecutor
let resolveToolOutputFile: typeof ToolOutputFilesModule.resolveToolOutputFile

interface ImageRecordParams {
  recordId: string
  outputId: string
  file: string
  width: number
  height: number
}

function imageRecord(params: ImageRecordParams): ImageRecord {
  const { recordId, outputId, file, width, height } = params
  const now = new Date().toISOString()

  return ImageRecordSchema.parse({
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
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0,
      actualUsd: 0,
      priceSource: 'mock',
      billed: true,
    },
  })
}

interface ToolRecordParams {
  toolId: string
  role: ToolRole
  recordId: string
  outputId: string
  inputs: ToolInputs
}

function toolRecord(params: ToolRecordParams): ToolRecord {
  const { toolId, role, recordId, outputId, inputs } = params
  const now = new Date().toISOString()

  return {
    id: toolId,
    createdAt: now,
    updatedAt: now,
    role,
    engine: 'builtin',
    source: { recordKind: 'image', recordId, outputId },
    inputs,
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

async function createCard(): Promise<{ recordId: string; outputId: string }> {
  const recordId = randomUUID()
  const outputId = randomUUID()
  const file = `${recordId}-0.png`
  const source = path.join(ROOT, 'images', file)

  await fs.mkdir(path.join(ROOT, 'images'), { recursive: true })

  await sharp({
    create: {
      width: 40,
      height: 20,
      channels: 4,
      background: { r: 200, g: 100, b: 50, alpha: 0.5 },
    },
  })
    .png()
    .toFile(source)

  await images.saveImage(imageRecord({ recordId, outputId, file, width: 40, height: 20 }))

  return { recordId, outputId }
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  runLocalTool = (await import('@/server/jobs/tool-run-local')).runLocalTool
  resolveToolOutputFile = (await import('@/server/jobs/tool-output-files')).resolveToolOutputFile
  images = await import('@/server/repos/images')
  tools = await import('@/server/repos/tools')
  createRealEsrExecutor = (await import('@/server/tools/upscale/realesr')).createRealEsrExecutor
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  process.env.UPSCALE_MOCK = PREVIOUS_MOCK
  process.env.RESTORE_MOCK = PREVIOUS_RESTORE_MOCK
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('runLocalTool', () => {
  it('runs the upscaler through the registry', async () => {
    const card = await createCard()
    const toolId = randomUUID()

    await tools.saveTool(toolRecord({ toolId, role: 'upscale', ...card, inputs: { scale: 2 } }))

    await runLocalTool(toolId, new AbortController().signal)

    const saved = await tools.getTool(toolId)
    const output = saved?.outputs[0]

    expect(saved?.status).toBe('completed')
    expect(saved?.outputs).toHaveLength(1)
    expect(output?.width).toBe(80)

    if (!output) {
      throw new Error('Missing tool output')
    }

    const hasFile = await fs
      .stat(resolveToolOutputFile(output.file))
      .then(() => {
        return true
      })
      .catch(() => {
        return false
      })

    expect(hasFile).toBe(true)
  })

  it('runs Restore through the queue and stores its outcome', async () => {
    const card = await createCard()
    const toolId = randomUUID()

    await tools.saveTool(
      toolRecord({ toolId, role: 'restore', ...card, inputs: { kind: 'faces' } }),
    )

    await runLocalTool(toolId, new AbortController().signal)

    const saved = await tools.getTool(toolId)

    expect(saved?.status).toBe('completed')
    expect(saved?.outcome).toBe('restored')
    expect(saved?.outputs).toHaveLength(1)
  })

  it('skips a job cancelled before it started', async () => {
    const card = await createCard()
    const toolId = randomUUID()
    const controller = new AbortController()

    await tools.saveTool(toolRecord({ toolId, role: 'upscale', ...card, inputs: { scale: 2 } }))
    controller.abort()

    await runLocalTool(toolId, controller.signal)

    const saved = await tools.getTool(toolId)

    expect(saved?.status).toBe('cancelled')
    expect(saved?.outputs).toEqual([])
  })

  it('leaves a record that is no longer active alone', async () => {
    const card = await createCard()
    const toolId = randomUUID()

    await tools.saveTool(toolRecord({ toolId, role: 'upscale', ...card, inputs: { scale: 2 } }))

    await tools.updateTool(toolId, (current) => {
      return { ...current, status: 'cancelled' }
    })

    await runLocalTool(toolId, new AbortController().signal)

    const saved = await tools.getTool(toolId)

    expect(saved?.status).toBe('cancelled')
    expect(saved?.outputs).toEqual([])
  })

  it('fails an unimplemented role with a clear message', async () => {
    const card = await createCard()
    const toolId = randomUUID()

    await tools.saveTool(
      toolRecord({
        toolId,
        role: 'segment',
        ...card,
        inputs: { points: [{ x: 0, y: 0, label: 1 }] },
      }),
    )

    await runLocalTool(toolId, new AbortController().signal)

    const saved = await tools.getTool(toolId)

    expect(saved?.status).toBe('failed')
    expect(saved?.error).toBe('The segment tool is not implemented yet')
  })
})

describe('session worker protocol', () => {
  it('sends a tile and returns the scaled buffer', async () => {
    const script = `
      const { parentPort } = require('node:worker_threads')
      parentPort.on('message', (message) => {
        const width = message.width * message.scale
        const height = message.height * message.scale
        const data = new Uint8ClampedArray(width * height * message.channels)
        data.fill(9)
        parentPort.postMessage(
          { type: 'result', id: message.id, width, height, channels: message.channels, data: data.buffer },
          [data.buffer],
        )
      })
    `

    const executor = createRealEsrExecutor({
      modelPath: '/tmp/not-used.onnx',
      spawn: () => {
        return adaptWorker(new Worker(script, { eval: true }))
      },
    })

    const output = await executor.runTile(
      {
        width: 2,
        height: 1,
        channels: 4,
        data: new Uint8ClampedArray([1, 2, 3, 4, 5, 6, 7, 8]),
      },
      { scale: 2 },
    )

    expect(output.width).toBe(4)
    expect(output.height).toBe(2)
    expect(output.channels).toBe(4)
    expect([...output.data]).toEqual(new Array(32).fill(9))
  })
})
