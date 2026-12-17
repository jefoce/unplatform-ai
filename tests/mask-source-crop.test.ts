import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { fullFrameFor } from '@/core/mask/frame'
import { padPngToFrame } from '@/server/tools/mask/pad'
import { cropModelOutputToSource } from '@/server/tools/mask/source-crop'

interface RawImage {
  data: Buffer
  width: number
  height: number
}

async function raw(png: Buffer): Promise<RawImage> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

  return { data, width: info.width, height: info.height }
}

function pixelAt(image: RawImage, x: number, y: number): [number, number, number] {
  const offset = (y * image.width + x) * 4

  return [image.data[offset] ?? 0, image.data[offset + 1] ?? 0, image.data[offset + 2] ?? 0]
}

async function twoTonePng(width: number, height: number): Promise<Buffer> {
  const data = Buffer.alloc(width * height * 4)

  for (let y = 0; y < height; y += 1) {
    const [r, g, b] = y < height / 2 ? [220, 40, 40] : [40, 40, 220]

    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4

      data[offset] = r
      data[offset + 1] = g
      data[offset + 2] = b
      data[offset + 3] = 255
    }
  }

  return sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()
}

describe('cropModelOutputToSource', () => {
  it('stores the raw output at the source aspect, padding removed', async () => {
    const source = await twoTonePng(1400, 600)
    const frame = fullFrameFor({ source: { width: 1400, height: 600 }, aspect: '16:9' })

    const model = await sharp({
      create: { width: 1360, height: 768, channels: 3, background: '#3355aa' },
    })
      .png()
      .toBuffer()

    expect(frame.frameHeight).toBeGreaterThan(600)

    const cropped = await raw(await cropModelOutputToSource({ bytes: model, frame }))

    expect(cropped.width).toBe(1400)
    expect(cropped.height).toBe(600)
    expect(source.length).toBeGreaterThan(0)
  })

  it('round trips a 7:3 source through the padded frame', async () => {
    const source = await twoTonePng(1400, 600)
    const frame = fullFrameFor({ source: { width: 1400, height: 600 }, aspect: '16:9' })
    const padded = await padPngToFrame({ png: source, frame })
    const cropped = await raw(await cropModelOutputToSource({ bytes: padded, frame }))

    expect(cropped.width).toBe(1400)
    expect(cropped.height).toBe(600)

    const top = pixelAt(cropped, 700, 20)
    const bottom = pixelAt(cropped, 700, 580)

    expect(top[0]).toBeGreaterThan(180)
    expect(bottom[2]).toBeGreaterThan(180)
  })

  it('leaves an area crop untouched', async () => {
    const bytes = await twoTonePng(300, 200)

    const frame = {
      mode: 'area-crop' as const,
      sourceWidth: 1400,
      sourceHeight: 600,
      frameWidth: 1400,
      frameHeight: 600,
      padX: 0,
      padY: 0,
      box: { x: 10, y: 20, width: 300, height: 200 },
    }

    expect(await cropModelOutputToSource({ bytes, frame })).toBe(bytes)
  })
})
