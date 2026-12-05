import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { assertMaskSize, maskWireRef } from '@/server/tools/mask/upload'

async function maskPng(width: number, height: number): Promise<Buffer> {
  return sharp(Buffer.alloc(width * height).fill(255), {
    raw: { width, height, channels: 1 },
  })
    .toColourspace('b-w')
    .png()
    .toBuffer()
}

describe('mask upload wire', () => {
  it('accepts a mask with the image size', async () => {
    await expect(
      assertMaskSize({ mask: await maskPng(8, 4), width: 8, height: 4 }),
    ).resolves.toBeUndefined()
  })

  it('rejects a mask with another size', async () => {
    await expect(
      assertMaskSize({ mask: await maskPng(8, 4), width: 10, height: 4 }),
    ).rejects.toThrow('does not match the image size')
  })

  it('builds the section 4 ref with image_index 1', () => {
    const sha256 = 'a'.repeat(64)

    expect(maskWireRef({ index: 2, sha256 })).toEqual({
      index: 2,
      image_index: 1,
      url: `upai-upload:${sha256}`,
    })
  })
})
