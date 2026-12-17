import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { executorTileSize, upscaleImage } from '@/server/tools/upscale/engine'
import { mockExecutor } from '@/server/tools/upscale/mock'

const ROOT = path.join(os.tmpdir(), `upscale-tile-size-${process.pid}-${Date.now()}`)

let source = ''

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })
  source = path.join(ROOT, 'source.png')

  await sharp({
    create: { width: 300, height: 200, channels: 3, background: { r: 120, g: 80, b: 40 } },
  })
    .png()
    .toFile(source)
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('upscale tile size', () => {
  it('keeps the model scale at the fixed and the shared tile size', async () => {
    for (const tileSize of [256, 512]) {
      const x4 = await upscaleImage({
        source,
        scale: 4,
        executor: mockExecutor,
        plan: null,
        tileSize,
      })

      expect([x4.width, x4.height]).toEqual([1200, 800])

      const x2 = await upscaleImage({
        source,
        scale: 2,
        executor: mockExecutor,
        plan: null,
        tileSize,
      })

      expect([x2.width, x2.height]).toEqual([600, 400])
    }
  })

  it('falls back to the shared tile size when the model is dynamic', async () => {
    const fixed = {
      ...mockExecutor,
      tileSize: async () => {
        return 256
      },
    }

    const dynamic = {
      ...mockExecutor,
      tileSize: async () => {
        return 0
      },
    }

    expect(await executorTileSize(fixed)).toBe(256)
    expect(await executorTileSize(dynamic)).toBe(512)
    expect(await executorTileSize(mockExecutor)).toBe(512)
  })
})
