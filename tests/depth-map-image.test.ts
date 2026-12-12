import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { runDepthImage } from '@/server/tools/depth/image'
import type { SourceImage } from '@/server/tools/source'

const ROOT = path.join(os.tmpdir(), `depth-map-image-${process.pid}-${randomUUID()}`)
const FILE = path.join(ROOT, 'source.png')

const SOURCE: SourceImage = {
  recordId: 'record-1',
  file: FILE,
  ref: 'record-1',
  width: 32,
  height: 16,
  hasAlpha: false,
  parentVersionId: null,
}

beforeAll(async () => {
  process.env.BLUR_MOCK = '1'
  await fs.mkdir(ROOT, { recursive: true })

  await sharp({
    create: { width: 32, height: 16, channels: 3, background: { r: 128, g: 128, b: 128 } },
  })
    .png()
    .toFile(FILE)
})

afterAll(async () => {
  delete process.env.BLUR_MOCK
  await fs.rm(ROOT, { recursive: true, force: true })
})

function bytesOf(output: Awaited<ReturnType<typeof runDepthImage>>): Buffer {
  if (!('data' in output)) {
    throw new Error('The depth image runner returned a file output')
  }

  return Buffer.from(output.data)
}

describe('depth map image', () => {
  it('keeps the source size as a grayscale PNG', async () => {
    const output = await runDepthImage({
      source: SOURCE,
      inputs: { invert: false, detail: 'standard' },
    })

    const metadata = await sharp(bytesOf(output)).metadata()

    expect(output.kind).toBe('image')
    expect(metadata.format).toBe('png')
    expect(metadata.width).toBe(32)
    expect(metadata.height).toBe(16)
    expect(metadata.channels).toBe(1)
  })

  it('keeps near bright and flips it when inverted', async () => {
    const bright = await runDepthImage({
      source: SOURCE,
      inputs: { invert: false, detail: 'standard' },
    })

    const dark = await runDepthImage({
      source: SOURCE,
      inputs: { invert: true, detail: 'standard' },
    })

    const brightRaw = await sharp(bytesOf(bright)).toColourspace('b-w').raw().toBuffer()
    const darkRaw = await sharp(bytesOf(dark)).toColourspace('b-w').raw().toBuffer()

    expect(brightRaw[0]).toBeGreaterThan(brightRaw[31] ?? 0)
    expect(darkRaw[0]).toBeLessThan(darkRaw[31] ?? 0)
  })
})
