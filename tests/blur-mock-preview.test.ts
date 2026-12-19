import path from 'node:path'

import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { readSource, resized } from '@/server/tools/blur-background/read'
import { runBlurPreview } from '@/server/tools/blur-background/run'

const { resolveToolSource } = vi.hoisted(() => {
  return { resolveToolSource: vi.fn() }
})

vi.mock('@/server/tools/source', () => {
  return { resolveToolSource }
})

const PHOTO = path.join(process.cwd(), 'tests/fixtures/engines/photo.jpg')
const MAX_SIDE = 340
const SUBJECT_POINT = { x: 0.56, y: 0.35 }
const BACKGROUND_POINT = { x: 0.88, y: 0.25 }
const PATCH_RADIUS = 4

interface PixelImage {
  data: Buffer
  width: number
  height: number
  channels: number
}

function meanDiff(params: {
  left: PixelImage
  right: PixelImage
  point: { x: number; y: number }
}): number {
  const { left, right, point } = params
  const centerX = Math.round(point.x * left.width)
  const centerY = Math.round(point.y * left.height)
  let total = 0
  let count = 0

  for (let offsetY = -PATCH_RADIUS; offsetY <= PATCH_RADIUS; offsetY += 1) {
    for (let offsetX = -PATCH_RADIUS; offsetX <= PATCH_RADIUS; offsetX += 1) {
      const x = centerX + offsetX
      const y = centerY + offsetY

      if (x < 0 || y < 0 || x >= left.width || y >= left.height) {
        continue
      }

      const index = (y * left.width + x) * left.channels

      for (let channel = 0; channel < 3; channel += 1) {
        total += Math.abs((left.data[index + channel] ?? 0) - (right.data[index + channel] ?? 0))
        count += 1
      }
    }
  }

  return total / Math.max(1, count)
}

beforeEach(() => {
  process.env.BLUR_MOCK = '1'
})

afterEach(() => {
  delete process.env.BLUR_MOCK
  resolveToolSource.mockReset()
})

describe('mock blur preview', () => {
  it('keeps the fixture subject sharp and blurs its background', async () => {
    resolveToolSource.mockResolvedValue({
      recordId: '',
      file: PHOTO,
      ref: 'uploads/saved-photo.jpg',
      width: 1360,
      height: 768,
      hasAlpha: false,
      parentVersionId: null,
    })

    const result = await runBlurPreview({
      request: { uploadId: 'mock-preview-photo', strength: 100, maxSide: MAX_SIDE },
    })

    const encoded = result.image.replace(/^data:image\/png;base64,/, '')

    const output = await sharp(Buffer.from(encoded, 'base64')).raw().toBuffer({
      resolveWithObject: true,
    })

    const source = await readSource(PHOTO)

    const original = await resized({ image: source, maxSide: MAX_SIDE })

    const left: PixelImage = {
      data: original.data,
      width: original.width,
      height: original.height,
      channels: 4,
    }

    const right: PixelImage = {
      data: output.data,
      width: output.info.width,
      height: output.info.height,
      channels: output.info.channels,
    }

    expect(right.width).toBe(left.width)
    expect(right.height).toBe(left.height)

    expect(meanDiff({ left, right, point: SUBJECT_POINT }), 'the subject stays sharp').toBeLessThan(
      1.5,
    )

    expect(
      meanDiff({ left, right, point: BACKGROUND_POINT }),
      'the background blurs',
    ).toBeGreaterThan(5)
  })
})
