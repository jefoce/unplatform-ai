import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'

import sharp from 'sharp'

import type { ImageSavedOutput } from '../../src/core/schemas/image-record'

export function savedOutput(recordId: string): ImageSavedOutput {
  return {
    id: randomUUID(),
    index: 0,
    status: 'saved',
    file: `${recordId}-0.png`,
    mediaType: 'image/png',
    width: 8,
    height: 8,
    bytes: 8,
    favorite: false,
    seed: null,
  }
}

export async function pngBytes(width = 8, height = 8): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 220, g: 40, b: 60, alpha: 1 },
    },
  })
    .png()
    .toBuffer()
}

export async function exists(file: string): Promise<boolean> {
  try {
    await fs.stat(file)

    return true
  } catch {
    return false
  }
}
