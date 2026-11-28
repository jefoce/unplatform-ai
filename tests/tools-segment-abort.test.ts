import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { afterAll, describe, expect, it, vi } from 'vitest'

import { SEGMENT_MODEL_SIDE_PX } from '@/core/constants'
import type { ToolSource } from '@/core/schemas/tool-record'
import type { EngineWorker } from '@/server/tools/onnx/engine-process'
import type * as Sam2Module from '@/server/tools/segment/sam2'
import { createSam2Client, type Sam2ClientParams } from '@/server/tools/segment/sam2'
import { segmentImage } from '@/server/tools/segment/segmenter'

import { createSilentWorker } from './helpers/silent-worker'

const state = vi.hoisted(() => {
  return {
    imagePath: '',
    spawn: null as (() => EngineWorker) | null,
  }
})

vi.mock('@/server/models/manifest', () => {
  return {
    findBuiltinModel: () => {
      return null
    },
    findBuiltinModelForRole: () => {
      return { id: 'sam2-tiny' }
    },
  }
})

vi.mock('@/server/models/store', () => {
  return {
    isModelInstalled: async () => {
      return true
    },
    modelBytesOnDisk: async () => {
      return 0
    },
    findModelFilePath: async (params: { prefix: string }) => {
      return `/models/abort/${params.prefix}.onnx`
    },
  }
})

vi.mock('@/server/tools/source', () => {
  return {
    resolveSource: async () => {
      return { file: state.imagePath }
    },
  }
})

vi.mock('@/server/tools/segment/sam2', async (importOriginal) => {
  const actual = await importOriginal<typeof Sam2Module>()

  return {
    ...actual,
    getSam2Client: (paths: Sam2ClientParams) => {
      if (isNil(state.spawn)) {
        throw new Error('No abort spawn configured')
      }

      return actual.getSam2Client({ ...paths, spawn: state.spawn })
    },
  }
})

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-segment-abort-'))

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('sam2 abort', () => {
  it('rejects an encode abort in under 100 ms and kills the child', async () => {
    const fake = createSilentWorker()

    const client = createSam2Client({
      encoderPath: 'encoder.onnx',
      decoderPath: 'decoder.onnx',
      spawn: () => {
        return fake.worker
      },
    })

    const controller = new AbortController()
    const data = new Float32Array(SEGMENT_MODEL_SIDE_PX * SEGMENT_MODEL_SIDE_PX * 3)

    const run = client.encode(data, controller.signal)
    const rejected = expect(run).rejects.toThrow('The segment run was cancelled')

    await fake.posted

    const startedAt = performance.now()

    controller.abort()
    await rejected

    expect(performance.now() - startedAt).toBeLessThan(100)
    expect(fake.isTerminated()).toBe(true)
  })
})

describe('segmenter abort', () => {
  it('rejects a segment abort in under 100 ms and kills the child', async () => {
    const fake = createSilentWorker()
    const imagePath = path.join(root, 'source.png')

    await sharp({
      create: { width: 8, height: 8, channels: 3, background: '#808080' },
    })
      .png()
      .toFile(imagePath)

    state.imagePath = imagePath

    state.spawn = () => {
      return fake.worker
    }

    const controller = new AbortController()
    const source: ToolSource = { recordKind: 'image', recordId: 'abort-record' }

    const run = segmentImage({
      source,
      inputs: { points: [{ x: 1, y: 1, label: 1 }] },
      signal: controller.signal,
    })

    const rejected = expect(run).rejects.toThrow('The segment run was cancelled')

    await fake.posted

    const startedAt = performance.now()

    controller.abort()
    await rejected

    expect(performance.now() - startedAt).toBeLessThan(100)
    expect(fake.isTerminated()).toBe(true)
  })
})
