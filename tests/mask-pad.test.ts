import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { fullFrameFor } from '@/core/mask/frame'
import { padPngToFrame } from '@/server/tools/mask/pad'

interface Pixel {
  r: number
  g: number
  b: number
}

interface RawImage {
  data: Buffer
  width: number
  height: number
}

async function solidPng(rgb: [number, number, number]): Promise<Buffer> {
  const [r, g, b] = rgb

  return sharp({
    create: { width: 400, height: 200, channels: 4, background: { r, g, b, alpha: 1 } },
  })
    .png()
    .toBuffer()
}

async function gradientPng(): Promise<Buffer> {
  const width = 400
  const height = 200
  const data = Buffer.alloc(width * height * 4)

  for (let y = 0; y < height; y += 1) {
    const value = Math.round((200 * y) / (height - 1))

    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4

      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
      data[offset + 3] = 255
    }
  }

  return sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()
}

async function raw(png: Buffer): Promise<RawImage> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

  return { data, width: info.width, height: info.height }
}

function pixelAt(image: RawImage, x: number, y: number): Pixel {
  const offset = (y * image.width + x) * 4

  return {
    r: image.data[offset] ?? 0,
    g: image.data[offset + 1] ?? 0,
    b: image.data[offset + 2] ?? 0,
  }
}

function luminance(pixel: Pixel): number {
  return Math.round((pixel.r + pixel.g + pixel.b) / 3)
}

describe('padPngToFrame', () => {
  it('pads to the request frame with the source colour, never opaque black', async () => {
    const source = await solidPng([200, 120, 60])
    const frame = fullFrameFor({ source: { width: 400, height: 200 }, aspect: '16:9' })
    const padded = await raw(await padPngToFrame({ png: source, frame }))

    expect(padded.width).toBe(frame.frameWidth)
    expect(padded.height).toBe(frame.frameHeight)
    expect(frame.padY).toBeGreaterThan(0)

    for (const y of [0, Math.floor(frame.padY / 2), frame.padY - 1]) {
      const pixel = pixelAt(padded, Math.floor(padded.width / 2), y)

      expect(luminance(pixel)).toBeGreaterThan(60)
      expect(Math.abs(pixel.r - 200)).toBeLessThanOrEqual(24)
      expect(Math.abs(pixel.g - 120)).toBeLessThanOrEqual(24)
      expect(Math.abs(pixel.b - 60)).toBeLessThanOrEqual(24)
    }
  })

  it('mirrors the edge content into the top padding', async () => {
    const source = await gradientPng()
    const frame = fullFrameFor({ source: { width: 400, height: 200 }, aspect: '16:9' })
    const padded = await raw(await padPngToFrame({ png: source, frame }))

    const topPad = luminance(pixelAt(padded, Math.floor(padded.width / 2), 0))
    const bottomPad = luminance(pixelAt(padded, Math.floor(padded.width / 2), padded.height - 1))
    const sourceTop = luminance(pixelAt(await raw(source), 200, 0))
    const sourceBottom = luminance(pixelAt(await raw(source), 200, 199))

    // The top pad reflects the dark top edge, the bottom pad the bright bottom.
    expect(Math.abs(topPad - sourceTop)).toBeLessThan(Math.abs(topPad - sourceBottom))
    expect(Math.abs(bottomPad - sourceBottom)).toBeLessThan(Math.abs(bottomPad - sourceTop))
    expect(topPad).toBeLessThan(60)
  })

  it('returns the image untouched when the frame has no padding', async () => {
    const source = await solidPng([10, 20, 30])
    const frame = fullFrameFor({ source: { width: 400, height: 200 }, aspect: '2:1' })

    expect(await padPngToFrame({ png: source, frame })).toBe(source)
  })
})
