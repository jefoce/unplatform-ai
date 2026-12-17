import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { MAX_IMAGE_PIXELS, UPSCALE_TILE_OVERLAP_PX } from '@/core/constants'
import type { EngineWorker } from '@/server/tools/onnx/engine-process'

const ROOT = path.join(os.tmpdir(), `cf-image-job-${process.pid}-${Date.now()}`)

let png = Buffer.alloc(0)
const seen: Record<string, unknown>[] = []

function fakeWorker(): EngineWorker {
  let listener: ((message: unknown) => void) | null = null

  return {
    pid: 4242,
    rssBytes: 0,
    postMessage(message: unknown): void {
      const request = message as { id: number; type: string }

      seen.push(request)

      queueMicrotask(() => {
        listener?.({
          id: request.id,
          type: 'image',
          width: 8,
          height: 4,
          ext: 'png',
          hasAlpha: false,
          data: png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength),
        })
      })
    },
    onMessage(callback: (message: unknown) => void): void {
      listener = callback
    },
    onError(): void {},
    onExit(): void {},
    onceExit(): void {},
    unref(): void {},
    async terminate(): Promise<void> {},
    isReady(): boolean {
      return true
    },
  }
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  png = await sharp({ create: { width: 8, height: 4, channels: 3, background: '#336699' } })
    .png()
    .toBuffer()
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('image jobs', () => {
  it('sends one image-job message and takes the encoded bytes back', async () => {
    const { createRealEsrExecutor } = await import('@/server/tools/upscale/realesr')
    const engine = await import('@/server/tools/upscale/engine')
    const sharpModule = await import('@/server/media/sharp')

    const executor = createRealEsrExecutor({
      modelPath: path.join(ROOT, 'fake-model'),
      spawn: () => {
        return fakeWorker()
      },
    })

    const sharpSpy = vi.spyOn(sharpModule.sharpQueue, 'run')
    const source = path.join(ROOT, `${randomUUID()}.png`)

    await fs.writeFile(source, png)

    const result = await engine.upscaleImageJob({
      source,
      scale: 2,
      executor,
      plan: null,
      tileSize: 8,
    })

    expect(
      seen.map((request) => {
        return request.type
      }),
    ).toEqual(['image-job'])

    expect(seen[0]?.sourcePath).toBe(source)
    expect(seen[0]?.maxImagePixels).toBe(MAX_IMAGE_PIXELS)
    expect(seen[0]?.overlap).toBe(UPSCALE_TILE_OVERLAP_PX)
    expect(sharpSpy).not.toHaveBeenCalled()
    expect(result.data.equals(png)).toBe(true)
    expect(result.width).toBe(8)
    expect(result.height).toBe(4)

    sharpSpy.mockRestore()
  })

  it('aborts by killing the child and leaves no output behind', async () => {
    const { createInferClient } = await import('@/server/tools/onnx/infer-client')
    const deferred = Promise.withResolvers<void>()
    let isTerminated = false

    const worker: EngineWorker = {
      pid: 4343,
      rssBytes: 0,
      postMessage(): void {
        deferred.resolve()
      },
      onMessage(): void {},
      onError(): void {},
      onExit(): void {},
      onceExit(): void {},
      unref(): void {},
      async terminate(): Promise<void> {
        isTerminated = true
      },
      isReady(): boolean {
        return true
      },
    }

    const client = createInferClient({
      spawn: () => {
        return worker
      },
      tool: 'upscale',
      modelPath: 'x',
    })

    const controller = new AbortController()

    const pending = client.request({
      message: { type: 'image-job' },
      signal: controller.signal,
    })

    await deferred.promise
    controller.abort()

    await expect(pending).rejects.toBeDefined()
    expect(isTerminated).toBe(true)
  })
})
