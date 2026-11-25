import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { upscaleImage } from '@/server/tools/upscale/engine'
import { mockExecutor } from '@/server/tools/upscale/mock'

const ROOT = path.join(os.tmpdir(), `upscale-image-format-${process.pid}-${Date.now()}`)

let source = ''

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })
  source = path.join(ROOT, 'source.png')

  await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 40, g: 120, b: 60 } },
  })
    .png()
    .toFile(source)
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('upscale image format', () => {
  it('writes video frames as png and standalone images as jpeg', async () => {
    const png = await upscaleImage({
      source,
      scale: 2,
      executor: mockExecutor,
      plan: null,
      format: 'png',
    })

    const jpeg = await upscaleImage({ source, scale: 2, executor: mockExecutor, plan: null })

    expect(png.format).toBe('png')
    expect(png.data.subarray(0, 4).toString('hex')).toBe('89504e47')
    expect(jpeg.format).toBe('jpeg')
    expect(jpeg.data.subarray(0, 2).toString('hex')).toBe('ffd8')
  })
})
