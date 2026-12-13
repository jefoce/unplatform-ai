import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it, vi } from 'vitest'

import { ImageInputSchema } from '@/core/schemas/image-record'
import { maskFrameOf } from '@/server/services/mask-frame'
import { MaskAlignmentError } from '@/server/tools/mask/align-guard'
import { compositeMaskResult } from '@/server/tools/mask/composite'

const { getUpload } = vi.hoisted(() => {
  return { getUpload: vi.fn() }
})

vi.mock('@/server/repos/uploads', () => {
  return { getUpload }
})

const WIDTH = 210
const HEIGHT = 90
const SHIFT = 20

function input(aspectRatio: string) {
  return ImageInputSchema.parse({
    presetId: 'custom.ep1.sdxl',
    prompt: '',
    count: 1,
    aspectRatio,
    resolution: null,
    quality: null,
    background: null,
    references: [],
    maskPrimaryImageId: 'primary',
    seed: null,
  })
}

/**
 * A fine per-column texture, shifted by `shift` pixels horizontally so a
 * misaligned mapping changes the ring around the area.
 */
function texture(shift: number): Buffer {
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const sourceX = (x + shift + WIDTH) % WIDTH
      const index = (y * WIDTH + x) * 4
      const value = (sourceX * 37 + y * 91) % 256

      data[index] = value
      data[index + 1] = (value * 3) % 256
      data[index + 2] = (value * 7) % 256
      data[index + 3] = 255
    }
  }

  return data
}

async function pngOf(data: Buffer): Promise<Buffer> {
  return sharp(data, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } })
    .png()
    .toBuffer()
}

async function maskPng(): Promise<Buffer> {
  const alpha = Buffer.alloc(WIDTH * HEIGHT)

  for (let y = 30; y < 60; y += 1) {
    for (let x = 50; x < 70; x += 1) {
      alpha[y * WIDTH + x] = 255
    }
  }

  return sharp(alpha, { raw: { width: WIDTH, height: HEIGHT, channels: 1 } })
    .png()
    .toBuffer()
}

describe('mask frame per transport', () => {
  it('records no pad for a native run whose aspect differs from the source', async () => {
    getUpload.mockResolvedValue({ width: WIDTH, height: HEIGHT })

    const frame = await maskFrameOf({ input: input('1:1'), transport: 'native-areas' })

    expect(frame).toMatchObject({
      mode: 'full-frame',
      frameWidth: WIDTH,
      frameHeight: HEIGHT,
      padX: 0,
      padY: 0,
    })
  })

  it('records the requested pad for a guide run', async () => {
    getUpload.mockResolvedValue({ width: WIDTH, height: HEIGHT })

    const frame = await maskFrameOf({ input: input('1:1'), transport: 'guide' })

    expect(frame).toMatchObject({ mode: 'full-frame', padY: 60 })
  })

  it('runs the alignment guard on an api full frame that moved', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-frame-transport-'))
    const sourceFile = path.join(root, 'source.png')

    await fs.writeFile(sourceFile, await pngOf(texture(0)))

    await expect(
      compositeMaskResult({
        sourceFile,
        result: await pngOf(texture(SHIFT)),
        masks: [{ png: await maskPng() }],
        featherPx: 0,
        isGuide: false,
        frame: {
          mode: 'full-frame',
          sourceWidth: WIDTH,
          sourceHeight: HEIGHT,
          frameWidth: WIDTH,
          frameHeight: HEIGHT,
          padX: 0,
          padY: 0,
          box: null,
        },
        guard: true,
      }),
    ).rejects.toBeInstanceOf(MaskAlignmentError)

    await fs.rm(root, { recursive: true, force: true })
  })
})
