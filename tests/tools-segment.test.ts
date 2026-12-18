import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Worker } from 'node:worker_threads'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { ImageRecord } from '@/core/schemas/image-record'
import type { ToolSource } from '@/core/schemas/tool-record'
import { ModelMissingError } from '@/core/tools/tool-errors'
import type * as ImagesModule from '@/server/repos/images'
import type * as Sam2Module from '@/server/tools/segment/sam2'
import type * as SegmenterModule from '@/server/tools/segment/segmenter'
import type * as SegmentRegistryModule from '@/server/tools/segmenter'

import { adaptWorker } from './stubs/engine-worker'

const ROOT = path.join(os.tmpdir(), `segment-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const PREVIOUS_MOCK = process.env.SEGMENT_MOCK
const SOURCE_PATH = '/tmp/segment-source.png'

process.env.STORAGE_ROOT = ROOT
process.env.SEGMENT_MOCK = '1'

let images: typeof ImagesModule
let segmenter: typeof SegmenterModule
let registry: typeof SegmentRegistryModule
let sam2: typeof Sam2Module
let source: ToolSource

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

async function createImage(): Promise<ToolSource> {
  const recordId = randomUUID()
  const outputId = randomUUID()
  const file = `${recordId}-0.png`
  const target = path.join(ROOT, 'images', file)

  await fs.mkdir(path.join(ROOT, 'images'), { recursive: true })

  await sharp({
    create: {
      width: 64,
      height: 48,
      channels: 4,
      background: { r: 200, g: 100, b: 50, alpha: 1 },
    },
  })
    .png()
    .toFile(target)

  await images.saveImage(imageRecord({ recordId, outputId, file, width: 64, height: 48 }))

  return { recordKind: 'image', recordId, outputId }
}

function fakeWorkerScript(): string {
  return `
const { parentPort } = require('node:worker_threads')

parentPort.on('message', (message) => {
  try {
    if (message.type === 'encode') {
      if (typeof message.sourcePath !== 'string') throw new Error('encoder source')
      if (!(message.maxImagePixels > 0)) throw new Error('pixel limit')

      const maps = [0, 1, 2].map((index) => {
        const data = Float32Array.from([index, index, index, index])
        return { dims: [1, 1, 2, 2], data: data.buffer }
      })

      parentPort.postMessage(
        { type: 'encoded', id: message.id, maps, width: 64, height: 48 },
        maps.map((map) => map.data),
      )
      return
    }

    if (message.type === 'decode') {
      const points = new Float32Array(message.points)
      const labels = new Int32Array(message.labels)
      const box = new Float32Array(message.box)

      if (message.maps.length !== 3) throw new Error('embedding count')
      if (points.length !== message.pointCount * 2) throw new Error('point count')
      if (labels.length !== message.pointCount) throw new Error('label count')
      if (box.length !== 0 && box.length !== 4) throw new Error('box size')
      if (message.width !== 64 || message.height !== 48) throw new Error('source size')

      const data = Uint8Array.from([137, 80, 78, 71])

      parentPort.postMessage(
        { type: 'mask', id: message.id, score: 0.75, width: 64, height: 48, data: data.buffer },
        [data.buffer],
      )
      return
    }

    throw new Error('unknown request')
  } catch (error) {
    parentPort.postMessage({ type: 'error', id: message.id, message: error.message })
  }
})
`
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  images = await import('@/server/repos/images')
  segmenter = await import('@/server/tools/segment/segmenter')
  registry = await import('@/server/tools/segmenter')
  sam2 = await import('@/server/tools/segment/sam2')
  source = await createImage()
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  process.env.SEGMENT_MOCK = PREVIOUS_MOCK
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('segment mock', () => {
  it('returns a deterministic circle and a score', async () => {
    segmenter.registerSegmentTool()

    const startedAt = performance.now()

    const result = await registry.runToolSegmenter({
      source,
      inputs: { points: [{ x: 32, y: 24, label: 1 }] },
      signal: new AbortController().signal,
    })

    const elapsed = performance.now() - startedAt

    expect(result.score).toBe(0.99)
    expect(result.mask.startsWith('data:image/png;base64,')).toBe(true)

    const base64 = result.mask.slice('data:image/png;base64,'.length)

    const raw = await sharp(Buffer.from(base64, 'base64'))
      .toColourspace('b-w')
      .raw()
      .toBuffer({ resolveWithObject: true })

    expect(raw.info.width).toBe(64)
    expect(raw.info.height).toBe(48)
    expect(raw.info.channels).toBe(1)
    expect(raw.data[24 * 64 + 32]).toBe(255)
    expect(raw.data[0]).toBe(0)

    console.log(`[segment] mock segmentation ${elapsed.toFixed(1)} ms`)
  })
})

describe('segment model', () => {
  it('returns the shared model missing error without the pack', async () => {
    const error = await segmenter
      .segmentImage({
        source,
        inputs: { points: [{ x: 32, y: 24, label: 1 }] },
        signal: new AbortController().signal,
      })
      .catch((thrown: unknown) => {
        return thrown
      })

    expect(error).toBeInstanceOf(ModelMissingError)

    expect((error as ModelMissingError).body).toEqual({
      code: 'model_missing',
      models: [expect.objectContaining({ id: 'sam2-tiny' })],
    })
  })
})

describe('sam2 client protocol', () => {
  it('sends encoder and decoder messages to the worker', async () => {
    const worker = adaptWorker(new Worker(fakeWorkerScript(), { eval: true }))

    const client = sam2.createSam2Client({
      encoderPath: 'encoder.onnx',
      decoderPath: 'decoder.onnx',
      spawn: () => {
        return worker
      },
    })

    try {
      const encoded = await client.encode(SOURCE_PATH)

      expect(encoded.embeddings.maps).toHaveLength(3)
      expect(encoded.embeddings.maps[2]?.data[0]).toBe(2)
      expect(encoded.width).toBe(64)
      expect(encoded.height).toBe(48)

      const mask = await client.decode({
        embeddings: encoded.embeddings,
        points: [{ x: 10, y: 20, label: 1 }],
        width: encoded.width,
        height: encoded.height,
      })

      expect(mask.width).toBe(64)
      expect(mask.height).toBe(48)
      expect(mask.score).toBe(0.75)
      expect([...mask.png]).toEqual([137, 80, 78, 71])

      const boxed = await client.decode({
        embeddings: encoded.embeddings,
        points: [{ x: 10, y: 20, label: 0 }],
        box: { x1: 1, y1: 2, x2: 30, y2: 40 },
        width: encoded.width,
        height: encoded.height,
      })

      expect(boxed.score).toBe(0.75)

      const boxOnly = await client.decode({
        embeddings: encoded.embeddings,
        points: [],
        box: { x1: 1, y1: 2, x2: 30, y2: 40 },
        width: encoded.width,
        height: encoded.height,
      })

      expect(boxOnly.score).toBe(0.75)
    } finally {
      await worker.terminate()
    }
  })
})
