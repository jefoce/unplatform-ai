import { createHash, randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { SEEDREAM_5_FLASH } from '@/core/presets/image/seedream/seedream-5-0-flash'
import { ImageRecordSchema } from '@/core/schemas/image-record'
import { maskComposite } from '@/server/jobs/image-mask-composite'
import { loadImage, saveImage } from '@/server/repos/images'
import { saveFileUpload } from '@/server/repos/uploads'

import { imageRecord } from './helpers/image-record'

const SIZE = 64

async function maskPng(): Promise<Buffer> {
  const data = Buffer.alloc(SIZE * SIZE * 4)

  for (let y = 16; y < 48; y += 1) {
    for (let x = 16; x < 48; x += 1) {
      const offset = (y * SIZE + x) * 4

      data[offset] = 255
      data[offset + 1] = 255
      data[offset + 2] = 255
      data[offset + 3] = 255
    }
  }

  return sharp(data, { raw: { width: SIZE, height: SIZE, channels: 4 } })
    .png()
    .toBuffer()
}

describe('mask composite report persistence', () => {
  it('stores the composite report additively on the record', async () => {
    const id = randomUUID()

    const baseBytes = await sharp({
      create: {
        width: SIZE,
        height: SIZE,
        channels: 4,
        background: { r: 30, g: 40, b: 50, alpha: 1 },
      },
    })
      .png()
      .toBuffer()

    const upload = await saveFileUpload({
      bytes: baseBytes,
      originalName: 'matting-edge-base.png',
      sha256: createHash('sha256').update(baseBytes).digest('hex'),
      width: SIZE,
      height: SIZE,
    })

    const record = imageRecord({
      id,
      input: {
        presetId: SEEDREAM_5_FLASH.id,
        maskMode: { transport: 'guide', regions: [], feather: 0 },
        maskPrimaryImageId: upload.id,
        masks: [`data:image/png;base64,${(await maskPng()).toString('base64')}`],
        references: [],
      },
    })

    await saveImage(record)

    const composite = await maskComposite({ record, index: 0, bytes: baseBytes })

    expect(isNil(composite)).toBe(false)

    const saved = await loadImage(id)

    expect(saved?.maskComposite).toEqual({
      blending: 'natural',
      edge: 'feather',
      edgeFallback: 'no matting model installed',
      blend: 'poisson',
      color: 'matched',
      seam: 'clear',
      grain: {
        isMatched: false,
        skipReason: 'clean-source',
        sourceNoise: 0,
        sourceSharpness: 0,
        modelNoise: 0,
        modelSharpness: 0,
        grainSigma: 0,
        sharpenAmount: 0,
      },
    })

    const withReport = ImageRecordSchema.parse({
      ...record,
      maskComposite: { edge: 'matting', blend: 'multi-band' },
    })

    expect(withReport.maskComposite).toEqual({ edge: 'matting', blend: 'multi-band' })
  })
})
