import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'
import { removeBackgroundImage } from '@/server/tools/matting/engine'
import { contentRect } from '@/server/tools/matting/letterbox'
import type { MattingExecutor } from '@/server/tools/matting/types'

interface SourceParams {
  width: number
  height: number
}

async function createSource(params: SourceParams): Promise<string> {
  const { width, height } = params
  const source = path.join(os.tmpdir(), `matting-shape-${randomUUID()}.png`)

  await sharp({
    create: { width, height, channels: 3, background: { r: 10, g: 20, b: 30 } },
  })
    .png()
    .toFile(source)

  return source
}

function solidExecutor(params: {
  fit: 'stretch' | 'letterbox'
  inputs: PixelBuffer[]
}): MattingExecutor {
  const { fit, inputs } = params

  return {
    async modelInfo() {
      return { width: 320, height: 320, epUsed: 'test', fit, kernel: 'cubic' }
    },
    async runMask(input: PixelBuffer) {
      inputs.push(input)

      return { width: 320, height: 320, data: new Float32Array(320 * 320).fill(1) }
    },
    async runMaskBatch(batch: PixelBuffer[]) {
      for (const input of batch) {
        inputs.push(input)
      }

      return batch.map(() => {
        return { width: 320, height: 320, data: new Float32Array(320 * 320).fill(1) }
      })
    },
  }
}

describe('matting model input', () => {
  it('letterboxes a fixed input shape and keeps the source size', async () => {
    const source = await createSource({ width: 160, height: 90 })
    const inputs: PixelBuffer[] = []

    try {
      const result = await removeBackgroundImage({
        source,
        edge: 'soft',
        executor: solidExecutor({ fit: 'letterbox', inputs }),
      })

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

  it('stretches the full frame to the square without black bars', async () => {
    const source = await createSource({ width: 160, height: 90 })
    const inputs: PixelBuffer[] = []

    try {
      await removeBackgroundImage({
        source,
        edge: 'soft',
        executor: solidExecutor({ fit: 'stretch', inputs }),
      })

      expect(inputs[0]?.width).toBe(320)
      expect(inputs[0]?.height).toBe(320)
      expect(Array.from(inputs[0]?.data.slice(0, 3) ?? [])).toEqual([10, 20, 30])
    } finally {
      await fs.rm(source, { force: true })
    }
  })
})

describe('letterbox mapping', () => {
  it('maps the source rect into the padded square and back', () => {
    const width = 160
    const height = 90
    const model = { width: 320, height: 320 }
    const content = contentRect({ width, height, model })

    expect(content).toEqual({ width: 320, height: 180, left: 0, top: 70 })

    const toModel = (x: number, y: number): { x: number; y: number } => {
      return {
        x: content.left + (x * content.width) / width,
        y: content.top + (y * content.height) / height,
      }
    }

    const fromModel = (x: number, y: number): { x: number; y: number } => {
      return {
        x: ((x - content.left) * width) / content.width,
        y: ((y - content.top) * height) / content.height,
      }
    }

    for (const point of [
      { x: 0, y: 0 },
      { x: 159, y: 89 },
      { x: 80, y: 45 },
    ]) {
      const modelPoint = toModel(point.x, point.y)
      const roundTrip = fromModel(modelPoint.x, modelPoint.y)

      expect(roundTrip.x).toBeCloseTo(point.x, 5)
      expect(roundTrip.y).toBeCloseTo(point.y, 5)
    }

    expect(toModel(0, 0).y).toBeGreaterThan(0)
    expect(toModel(0, height).y).toBeLessThanOrEqual(model.height)
  })
})
