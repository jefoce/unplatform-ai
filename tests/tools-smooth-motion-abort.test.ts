import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'

import { createRifeEngine, type RifeEngine } from '@/server/tools/smooth-motion/session'
import { smoothFrames, type SmoothImage } from '@/server/tools/smooth-motion/smooth-frames'

import { createSilentWorker } from './helpers/silent-worker'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-smooth-abort-'))

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

function solidImage(): SmoothImage {
  return { width: 2, height: 2, data: new Uint8ClampedArray(2 * 2 * 4).fill(128) }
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
    const framePath = path.join(root, 'frame.png')
    const outDir = path.join(root, 'out')

    await sharp({
      create: { width: 4, height: 4, channels: 3, background: '#808080' },
    })
      .png()
      .toFile(framePath)

    const engine = createRifeEngine({
      modelPath: path.join(root, 'frames', 'model.onnx'),
      spawn: () => {
        return fake.worker
      },
    })

    const controller = new AbortController()

    const run = smoothFrames({
      frames: [framePath, framePath],
      outDir,
      mode: '2x',
      engine,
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
    }

    const framePath = path.join(root, 'between.png')
    const outDir = path.join(root, 'between-out')

    await sharp({
      create: { width: 4, height: 4, channels: 3, background: '#808080' },
    })
      .png()
      .toFile(framePath)

    const controller = new AbortController()

    const run = smoothFrames({
      frames: [framePath, framePath],
      outDir,
      mode: '2x',
      engine,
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
