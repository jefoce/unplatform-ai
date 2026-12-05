import { describe, expect, it } from 'vitest'

import sharp from 'sharp'

import { readMaskAlpha } from '@/server/tools/mask/pixels'

const SIDE = 16

async function halfRectPng(): Promise<Buffer> {
  const mask = new Uint8Array(SIDE * SIDE)

  for (let y = 0; y < SIDE; y += 1) {
    for (let x = 0; x < SIDE / 2; x += 1) {
      mask[y * SIDE + x] = 255
    }
  }

  return sharp(Buffer.from(mask), {
    raw: { width: SIDE, height: SIDE, channels: 1 },
  })
    .png()
    .toBuffer()
}

describe('rectangle feather', () => {
  it('softens the alpha edge of a hard rectangle mask', async () => {
    const alpha = await readMaskAlpha({
      png: await halfRectPng(),
      width: SIDE,
      height: SIDE,
      featherPx: 4,
    })

    expect(alpha[8 * SIDE + 7]).toBeGreaterThan(0)
    expect(alpha[8 * SIDE + 7]).toBeLessThan(255)
  })
})
