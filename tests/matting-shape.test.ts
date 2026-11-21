import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import type { PixelBuffer } from '@/core/tools/tiling/seam'
import { type MattingExecutor, removeBackgroundImage } from '@/server/tools/matting/engine'

describe('matting model input', () => {
  it('letterboxes a fixed input shape and keeps the source size', async () => {
    const source = path.join(os.tmpdir(), `matting-shape-${randomUUID()}.png`)

    await sharp({
      create: { width: 160, height: 90, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .png()
      .toFile(source)

    const inputs: PixelBuffer[] = []

    const executor: MattingExecutor = {
      async modelInfo() {
        return { width: 320, height: 320, epUsed: 'test' }
      },
      async runMask(input: PixelBuffer) {
        inputs.push(input)

        return { width: 320, height: 320, data: new Float32Array(320 * 320).fill(1) }
      },
    }

    try {
      const result = await removeBackgroundImage({ source, edge: 'soft', executor })

      expect(result.width).toBe(160)
      expect(result.height).toBe(90)
      expect(inputs).toHaveLength(1)
      expect(inputs[0]?.width).toBe(320)
      expect(inputs[0]?.height).toBe(320)
      expect(Array.from(inputs[0]?.data.slice(0, 3) ?? [])).toEqual([0, 0, 0])

      const decoded = await sharp(result.data).ensureAlpha().raw().toBuffer()

      expect(decoded[3]).toBe(255)
    } finally {
      await fs.rm(source, { force: true })
    }
  })
})
