import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { createRifeEngine, type RifeEngine } from '@/server/tools/smooth-motion/session'
import { type SmoothImage } from '@/server/tools/smooth-motion/smooth-frames'
import { smoothRawFrames } from '@/server/tools/smooth-motion/smooth-raw'
import type { RawFramesEncoder } from '@/server/tools/video/raw-frames'

import { createSilentWorker } from './helpers/silent-worker'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-smooth-abort-'))

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

const WIDTH = 4
const HEIGHT = 4

function solidImage(): SmoothImage {
  return { width: 2, height: 2, data: new Uint8ClampedArray(2 * 2 * 4).fill(128) }
}

function rawFrames(count: number): AsyncIterable<Buffer> {
  return {
    async *[Symbol.asyncIterator]() {
      for (let index = 0; index < count; index += 1) {
        yield Buffer.alloc(WIDTH * HEIGHT * 3, 128)
      }
    },
  }
}

const encoder: RawFramesEncoder = {
  async write() {
    // The abort tests only care about the frame loop.
  },
  async close() {
    // Nothing to close.
  },
  async abort() {
    // No child process in these tests.
  },
}

describe('smooth motion session abort', () => {
  it('rejects a run abort in under 100 ms and kills the child', async () => {
    const fake = createSilentWorker()

    const engine = createRifeEngine({
      modelPath: path.join(root, 'session', 'model.onnx'),
      spawn: () => {
        return fake.worker
      },
    })

    const controller = new AbortController()

    const run = engine.run(
      { first: solidImage(), second: solidImage(), timestep: 0.5 },
      controller.signal,
    )

    const rejected = expect(run).rejects.toThrow('The smooth-motion run was cancelled')

    await fake.posted

    const startedAt = performance.now()

    controller.abort()
    await rejected

    expect(performance.now() - startedAt).toBeLessThan(100)
    expect(fake.isTerminated()).toBe(true)
  })
})

describe('smooth frames abort', () => {
  it('rejects a frame abort in under 100 ms and kills the child', async () => {
    const fake = createSilentWorker()

    const engine = createRifeEngine({
      modelPath: path.join(root, 'frames', 'model.onnx'),
      spawn: () => {
        return fake.worker
      },
    })

    const controller = new AbortController()

    const run = smoothRawFrames({
      frames: rawFrames(2),
      encoder,
      width: WIDTH,
      height: HEIGHT,
      mode: '2x',
      engine,
      totalFrames: 2,
      budgetBytes: 1024 ** 3,
      spillDir: path.join(root, 'spill'),
      signal: controller.signal,
    })

    const rejected = expect(run).rejects.toThrow('The smooth-motion run was cancelled')

    await fake.posted

    const startedAt = performance.now()

    controller.abort()
    await rejected

    expect(performance.now() - startedAt).toBeLessThan(100)
    expect(fake.isTerminated()).toBe(true)
  })
})

describe('smooth frames abort between frames', () => {
  it('calls engine abort when no request is pending', async () => {
    let isAborted = false

    const engine: RifeEngine = {
      async run(params) {
        return params.first
      },
      abort() {
        isAborted = true
      },
      release() {
        // The fake engine holds no frame buffers.
      },
      bufferedBytes() {
        return 0
      },
    }

    const controller = new AbortController()

    const run = smoothRawFrames({
      frames: rawFrames(2),
      encoder,
      width: WIDTH,
      height: HEIGHT,
      mode: '2x',
      engine,
      totalFrames: 2,
      budgetBytes: 1024 ** 3,
      spillDir: path.join(root, 'between-spill'),
      signal: controller.signal,
      onProgress: ({ done }) => {
        if (done === 1) {
          controller.abort()
        }
      },
    })

    await expect(run).rejects.toThrow('Tool cancelled')
    expect(isAborted).toBe(true)
  })
})
