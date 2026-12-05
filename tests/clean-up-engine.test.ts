import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { cleanUpPaintAlpha } from '@/server/tools/clean-up/compose'
import { cleanUpImage } from '@/server/tools/clean-up/engine'
import { cleanUpBbox, cleanUpCrop } from '@/server/tools/clean-up/geometry'
import { mockCleanUpExecutor } from '@/server/tools/clean-up/mock'

const WIDTH = 320
const HEIGHT = 200
const PAINT = { left: 100, top: 60, size: 64 }

async function writeSource(dir: string): Promise<{ file: string; pixels: Buffer }> {
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const index = (y * WIDTH + x) * 4

      pixels[index] = (x * 3) % 256
      pixels[index + 1] = (y * 7) % 256
      pixels[index + 2] = (x + y) % 256
      pixels[index + 3] = 255
    }
  }

  const file = path.join(dir, 'source.png')

  await sharp(pixels, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } })
    .png()
    .toFile(file)

  return { file, pixels }
}

function paintedMask(): Uint8Array {
  const mask = new Uint8Array(WIDTH * HEIGHT)

  for (let y = PAINT.top; y < PAINT.top + PAINT.size; y += 1) {
    for (let x = PAINT.left; x < PAINT.left + PAINT.size; x += 1) {
      mask[y * WIDTH + x] = 255
    }
  }

  return mask
}

describe('clean up crop', () => {
  it('centers on a box in the middle', () => {
    const crop = cleanUpCrop({
      imageWidth: 1000,
      imageHeight: 800,
      bbox: { left: 400, top: 300, width: 100, height: 100 },
    })

    expect(crop).toMatchObject({ left: 194, top: 94, width: 512, height: 512, isPadded: false })
  })

  it('shifts the square inward near an edge instead of shrinking it', () => {
    const crop = cleanUpCrop({
      imageWidth: 1000,
      imageHeight: 800,
      bbox: { left: 940, top: 10, width: 40, height: 40 },
    })

    expect(crop.width).toBe(512)
    expect(crop.left).toBe(488)
    expect(crop.top).toBe(0)
  })

  it('clamps a corner box to the image corner', () => {
    const crop = cleanUpCrop({
      imageWidth: 1000,
      imageHeight: 800,
      bbox: { left: 0, top: 0, width: 10, height: 10 },
    })

    expect(crop.left).toBe(0)
    expect(crop.top).toBe(0)
    expect(crop.width).toBe(512)
  })

  it('pads the full image when the square exceeds the short side', () => {
    const crop = cleanUpCrop({
      imageWidth: 600,
      imageHeight: 400,
      bbox: { left: 40, top: 40, width: 500, height: 300 },
    })

    expect(crop).toMatchObject({
      left: 0,
      top: 0,
      width: 600,
      height: 400,
      squareSide: 600,
      offsetX: 0,
      offsetY: 100,
      isPadded: true,
    })
  })
})

describe('clean up bbox', () => {
  it('wraps the painted square', () => {
    const bbox = cleanUpBbox({ mask: paintedMask(), width: WIDTH, height: HEIGHT })

    expect(bbox).toEqual({
      left: PAINT.left,
      top: PAINT.top,
      width: PAINT.size,
      height: PAINT.size,
    })
  })

  it('returns null for an empty mask', () => {
    expect(
      cleanUpBbox({ mask: new Uint8Array(WIDTH * HEIGHT), width: WIDTH, height: HEIGHT }),
    ).toBe(null)
  })
})

describe('clean up paste', () => {
  it('keeps every pixel outside the feathered mask byte for byte', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'clean-up-'))
    const { file, pixels } = await writeSource(dir)
    const mask = paintedMask()

    const result = await cleanUpImage({ sourceFile: file, mask, executor: mockCleanUpExecutor })

    const decoded = await sharp(result.data)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    expect(decoded.info.width).toBe(WIDTH)
    expect(decoded.info.height).toBe(HEIGHT)

    const alpha = cleanUpPaintAlpha({ mask, width: WIDTH, height: HEIGHT })
    let changed = 0

    for (const [index, element] of alpha.entries()) {
      if ((element ?? 0) > 0) {
        continue
      }

      const offset = index * 4

      expect(decoded.data[offset]).toBe(pixels[offset])
      expect(decoded.data[offset + 1]).toBe(pixels[offset + 1])
      expect(decoded.data[offset + 2]).toBe(pixels[offset + 2])
      expect(decoded.data[offset + 3]).toBe(pixels[offset + 3])
    }

    const center = (PAINT.top + PAINT.size / 2) * WIDTH + PAINT.left + PAINT.size / 2

    for (let channel = 0; channel < 3; channel += 1) {
      if (decoded.data[center * 4 + channel] !== pixels[center * 4 + channel]) {
        changed += 1
      }
    }

    expect(changed).toBeGreaterThan(0)
  })

  it('paints the mock color inside the mask', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'clean-up-'))
    const { file } = await writeSource(dir)
    const mask = paintedMask()

    const result = await cleanUpImage({ sourceFile: file, mask, executor: mockCleanUpExecutor })

    const decoded = await sharp(result.data)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    let painted = 0

    for (let y = PAINT.top; y < PAINT.top + PAINT.size; y += 1) {
      for (let x = PAINT.left; x < PAINT.left + PAINT.size; x += 1) {
        const offset = (y * WIDTH + x) * 4

        if (
          decoded.data[offset] === 244 &&
          decoded.data[offset + 1] === 62 &&
          decoded.data[offset + 2] === 120
        ) {
          painted += 1
        }
      }
    }

    expect(painted).toBeGreaterThan(0)
  })

  it('fills painted pixels through the mock engine', async () => {
    const input = {
      image: {
        width: 512,
        height: 512,
        channels: 3 as const,
        data: new Uint8ClampedArray(512 * 512 * 3),
      },
      mask: new Uint8Array(512 * 512),
    }

    const output = await mockCleanUpExecutor.run(input)

    expect(output.width).toBe(512)
    expect(output.height).toBe(512)
    expect(output.channels).toBe(3)
  })
})
