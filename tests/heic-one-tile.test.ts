import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, describe, expect, it, vi } from 'vitest'

import { STORAGE_TMP_DIR } from '@/server/paths'

const P3 = path.join(process.cwd(), 'tests', 'fixtures', 'media', 'sample-heic-p3.heic')

vi.mock('@/server/media/ffmpeg', () => {
  return {
    runFfmpeg: async (params: { args: string[] }) => {
      const output = params.args.at(-1) ?? ''

      const tile = await sharp({
        create: {
          width: 512,
          height: 512,
          channels: 3,
          background: { r: 200, g: 50, b: 50 },
        },
      })
        .png()
        .toBuffer()

      await fs.writeFile(output, tile)
    },
  }
})

async function heicTemps(): Promise<string[]> {
  const names = await fs.readdir(STORAGE_TMP_DIR).catch(() => {
    return []
  })

  return names.filter((name) => {
    return name.startsWith('heic-') && name.endsWith('.png')
  })
}

afterAll(async () => {
  await fs.rm(STORAGE_TMP_DIR, { recursive: true, force: true })
})

describe('convertHeicToJpeg size guard', () => {
  it('fails when ffmpeg returns one 512px tile instead of the header size', async () => {
    const { convertHeicToJpeg } = await import('@/server/media/heic')

    await expect(convertHeicToJpeg(P3)).rejects.toThrow("This HEIC photo can't be read")
    expect(await heicTemps()).toEqual([])
  })
})
