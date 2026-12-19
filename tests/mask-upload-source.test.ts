import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { assertMaskSize, decodeMaskDataUrl } from '@/server/media/mask-wire'
import { buildImageBody } from '@/server/providers/custom/body'
import { saveFileUpload } from '@/server/repos/uploads'
import { resolveUploadSource } from '@/server/uploads/upload-source'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

async function maskPng(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: '#ffffff' } })
    .png()
    .toBuffer()
}

function dataUrlOf(bytes: Buffer): string {
  return `data:image/png;base64,${bytes.toString('base64')}`
}

describe('mask upload source', () => {
  it('resolves an upload as an editor source with its real size', async () => {
    const bytes = await maskPng(5, 3)

    const upload = await saveFileUpload({
      bytes,
      originalName: 'mask-primary.png',
      sha256: 'a'.repeat(64),
    })

    const source = await resolveUploadSource(upload.id)

    expect(source.width).toBe(5)
    expect(source.height).toBe(3)
    expect(source.uploadId).toBe(upload.id)
  })

  it('rejects a mask whose size does not match the image', async () => {
    const mask = await maskPng(4, 2)

    await expect(assertMaskSize({ mask, width: 8, height: 2 })).rejects.toThrow(
      'does not match the image size',
    )
  })

  it('decodes a PNG data URL and refuses another type', async () => {
    const mask = await maskPng(2, 2)

    expect(decodeMaskDataUrl(dataUrlOf(mask)).equals(mask)).toBe(true)

    expect(() => {
      return decodeMaskDataUrl('data:image/jpeg;base64,AAAA')
    }).toThrow('Mask is not a PNG data URL')
  })
})

function imageInput(): ImageGenerationInput {
  return {
    presetId: SEEDREAM_5_FLASH.id,
    prompt: 'paint the mask',
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    references: [],
    seed: null,
  }
}

describe('custom image body masks', () => {
  it('carries uploaded masks into the image job body', () => {
    const mask = { index: 1, image_index: 1, url: 'upai-upload:abc' }

    const body = buildImageBody({ preset: SEEDREAM_5_FLASH, input: imageInput(), references: [] }, [
      mask,
    ])

    expect(body.masks).toEqual([mask])
  })

  it('leaves the masks field out when there are none', () => {
    const body = buildImageBody({ preset: SEEDREAM_5_FLASH, input: imageInput(), references: [] })

    expect(body.masks).toBeUndefined()
  })

  it('sends no prompt when the model takes none', () => {
    const preset = { ...SEEDREAM_5_FLASH, promptMaxChars: 0 }

    const body = buildImageBody({ preset, input: imageInput(), references: [] })

    expect(body.prompt).toBe('')
  })
})
