import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { ToolSource } from '@/core/schemas/tool-record'
import type * as SegmenterModule from '@/server/tools/segment/segmenter'

const state = vi.hoisted(() => {
  return {
    imagePath: '',
    encodeArgs: [] as unknown[],
  }
})

vi.mock('@/server/models/manifest', () => {
  return {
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
    findModelFilePath: async (params: { prefix: string }) => {
      return `/models/segment/${params.prefix}.onnx`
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

vi.mock('@/server/tools/segment/sam2', () => {
  const maps = [0, 1, 2].map(() => {
    return { dims: [1, 1, 2, 2], data: new Float32Array([0, 0, 0, 0]) }
  })

  const png = Uint8Array.from([137, 80, 78, 71])

  return {
    getSam2Client: () => {
      return {
        encode: async (source: unknown) => {
          state.encodeArgs.push(source)

          return { embeddings: { maps }, maps, width: 64, height: 48 }
        },
        decode: async () => {
          return {
            png,
            logits: new Float32Array(64 * 48),
            width: 64,
            height: 48,
            score: 0.75,
          }
        },
      }
    },
  }
})

const ROOT = path.join(os.tmpdir(), `segment-main-sharp-${process.pid}-${Date.now()}`)

let segmenter: typeof SegmenterModule

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  const imagePath = path.join(ROOT, 'source.png')

  await sharp({
    create: { width: 64, height: 48, channels: 3, background: '#808080' },
  })
    .png()
    .toFile(imagePath)

  state.imagePath = imagePath
  segmenter = await import('@/server/tools/segment/segmenter')
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('segment preprocessing', () => {
  it('does not decode or resize in the main process', async () => {
    const sharpModule = await import('@/server/media/sharp')
    const sharpSpy = vi.spyOn(sharpModule.sharpQueue, 'run')
    const source: ToolSource = { recordKind: 'image', recordId: 'segment-sharp' }

    const outcome = await segmenter
      .segmentImage({
        source,
        inputs: { points: [{ x: 32, y: 24, label: 1 }] },
        signal: new AbortController().signal,
      })
      .catch((error: unknown) => {
        return error instanceof Error ? error : new Error(String(error))
      })

    expect(sharpSpy).not.toHaveBeenCalled()

    if (outcome instanceof Error) {
      throw outcome
    }

    expect(state.encodeArgs[0]).toBe(state.imagePath)
    expect(outcome.mask.startsWith('data:image/png;base64,')).toBe(true)

    sharpSpy.mockRestore()
  })
})
