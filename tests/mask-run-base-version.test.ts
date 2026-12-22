import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { SEEDREAM_5_FLASH } from '@/core/presets/image/seedream/seedream-5-0-flash'
import { maskComposite } from '@/server/jobs/image-mask-composite'
import { readEditStack } from '@/server/repos/edit-stacks'
import { saveFileUpload } from '@/server/repos/uploads'

import { createThreeVersionStack } from './helpers/edit-version-fixtures'
import { imageRecord } from './helpers/image-record'

interface MaskRect {
  x: number
  y: number
  width: number
  height: number
}

interface MaskRectPngParams {
  width: number
  height: number
  rect: MaskRect
}

async function maskRectPng(params: MaskRectPngParams): Promise<Buffer> {
  const { width, height, rect } = params
  const data = Buffer.alloc(width * height * 4)

  for (let y = rect.y; y < rect.y + rect.height; y += 1) {
    for (let x = rect.x; x < rect.x + rect.width; x += 1) {
      const offset = (y * width + x) * 4

      data[offset] = 255
      data[offset + 1] = 255
      data[offset + 2] = 255
      data[offset + 3] = 255
    }
  }

  return sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()
}

async function solidPng(width: number, height: number, rgb: number[]): Promise<Buffer> {
  const [r, g, b] = rgb

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: r ?? 0, g: g ?? 0, b: b ?? 0, alpha: 1 },
    },
  })
    .png()
    .toBuffer()
}

describe('the mask run base version', () => {
  it('composites onto the version the mask was opened on and parents there', async () => {
    const root = process.env.STORAGE_ROOT ?? ''
    const { card, upscaled } = await createThreeVersionStack(root)
    const uploadBytes = await solidPng(8, 8, [220, 40, 60])

    const upload = await saveFileUpload({
      bytes: uploadBytes,
      originalName: 'mask-primary.png',
      sha256: createHash('sha256').update(uploadBytes).digest('hex'),
      width: 8,
      height: 8,
    })

    const mask = await maskRectPng({
      width: upscaled.width,
      height: upscaled.height,
      rect: { x: 20, y: 20, width: 40, height: 40 },
    })

    const result = await solidPng(upscaled.width, upscaled.height, [20, 200, 40])
    const generationId = randomUUID()

    const record = imageRecord({
      id: generationId,
      attachedTo: { recordId: card.recordId, versionId: upscaled.id },
      input: {
        presetId: SEEDREAM_5_FLASH.id,
        maskMode: { transport: 'guide', regions: [], feather: 0 },
        maskPrimaryImageId: upload.id,
        maskSourceRecordId: card.recordId,
        masks: [`data:image/png;base64,${mask.toString('base64')}`],
        references: [],
      },
    })

    const composite = await maskComposite({ record, index: 0, bytes: result })

    if (composite === null) {
      throw new Error('Expected a composited mask result')
    }

    const { data, info } = await sharp(composite.bytes)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    const offset = (10 * info.width + 10) * 4

    expect(info.width).toBe(upscaled.width)
    expect(info.height).toBe(upscaled.height)
    expect([data[offset], data[offset + 1], data[offset + 2]]).toEqual([10, 120, 200])

    const stack = await readEditStack(card.recordId)

    if (isNil(stack)) {
      throw new Error('Expected the source stack')
    }

    const visible = stack.versions.find((version) => {
      return version.generationId === generationId && version.hidden !== true
    })

    expect(visible?.parentId).toBe(upscaled.id)
    expect(visible?.width).toBe(upscaled.width)
    expect(visible?.height).toBe(upscaled.height)

    if (isNil(visible)) {
      throw new Error('Expected the visible mask version')
    }

    const versionBytes = await fs.readFile(path.join(root, visible.file))

    expect(versionBytes.equals(composite.bytes)).toBe(true)
  })
})
