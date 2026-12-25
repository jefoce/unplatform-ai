import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import type { EngineWorker } from '../src/server/tools/onnx/engine-process'
import { createRifeEngine, type RifeEngine } from '../src/server/tools/smooth-motion/session'
import { runRawSmoothMotion } from '../src/server/tools/smooth-motion/stream'
import { createFrameStore } from '../src/server/tools/video/frame-store'
import { SMALL_CLIP_COLOR } from './helpers/video-color'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-buffer-release-'))

const FIXTURE = path.join(process.cwd(), 'tests/fixtures/media/sample.mp4')

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

/**
 * Worker that answers a rife request with a plain rgb result.
 */
function createReplyWorker(): EngineWorker {
  const listeners: ((message: unknown) => void)[] = []

  return {
    pid: undefined,
    rssBytes: 0,
    postMessage(message) {
      const request = message as { id: number; width: number; height: number }

      for (const listener of listeners) {
        listener({
          type: 'result',
          id: request.id,
          width: request.width,
          height: request.height,
          channels: 3,
          dtype: 'u8',
          data: new ArrayBuffer(request.width * request.height * 3),
          epUsed: 'fake',
        })
      }
    },
    onMessage(listener) {
      listeners.push(listener)
    },
    onError() {
      // The fake worker never fails.
    },
    onExit() {
      // The fake worker never exits.
    },
    onceExit() {
      // The fake worker never exits.
    },
    unref() {
      // No child process to unref.
    },
    async terminate() {
      // No child process to terminate.
    },
    isReady() {
      return true
    },
  }
}

describe('video buffer release', () => {
  it('drops every in-memory frame on clear', async () => {
    const store = createFrameStore({ dir: path.join(root, 'store'), budgetBytes: 1024 ** 3 })

    const refs = await Promise.all([
      store.put(Buffer.alloc(64, 1)),
      store.put(Buffer.alloc(64, 2)),
      store.put(Buffer.alloc(64, 3)),
    ])

    expect(store.count()).toBe(3)

    await store.clear()

    expect(store.count()).toBe(0)

    expect(
      refs.map((ref) => {
        return ref.buffer
      }),
    ).toEqual([null, null, null])
  })

  it('releases the engine reply buffers after the run', async () => {
    const engine = createRifeEngine({
      modelPath: path.join(root, 'session', 'model.onnx'),
      spawn: () => {
        return createReplyWorker()
      },
    })

    const width = 1920
    const height = 1080

    const image = {
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }

    await engine.run({ first: image, second: image, timestep: 0.5 })

    expect(engine.bufferedBytes()).toBeGreaterThan(width * height * 3)

    engine.release()

    expect(engine.bufferedBytes()).toBe(0)
  })

  it('releases the engine when the raw run finishes', async () => {
    let isReleased = false

    const engine: RifeEngine = {
      async run(params) {
        return params.first
      },
      abort() {
        // The fake engine never spawns a child.
      },
      release() {
        isReleased = true
      },
      bufferedBytes() {
        return 0
      },
    }

    await runRawSmoothMotion({
      sourcePath: FIXTURE,
      outPath: path.join(root, 'smooth.mp4'),
      width: 320,
      height: 240,
      fps: 48,
      sourceFps: 24,
      audioCodec: 'aac',
      shouldKeepAudio: true,
      mode: '2x',
      engine,
      totalFrames: 24,
      budgetBytes: 1024 ** 3,
      spillDir: path.join(root, 'spill'),
      color: SMALL_CLIP_COLOR,
      signal: AbortSignal.timeout(60_000),
    })

    expect(isReleased).toBe(true)
  })
})
