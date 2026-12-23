import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { crc32, deflateSync } from 'node:zlib'

import { isNil } from 'lodash-es'
import sharp from 'sharp'
import { afterAll, describe, expect, it, vi } from 'vitest'

import { convertHeicToJpeg, pngChunk } from '@/server/media/heic'
import { STORAGE_TMP_DIR } from '@/server/paths'

import { findBuiltFfmpeg } from './helpers/built-ffmpeg'

const builtFfmpeg = findBuiltFfmpeg()

if (!isNil(builtFfmpeg)) {
  vi.stubEnv('FFMPEG_PATH', builtFfmpeg)
}

const MEDIA = path.join(process.cwd(), 'tests', 'fixtures', 'media')
const P3 = path.join(MEDIA, 'sample-heic-p3.heic')
const ROTATED = path.join(MEDIA, 'sample-heic-rotated.heic')
const SOURCE = path.join(MEDIA, 'sample-heic-p3-source.png')

function pngWithIcc(png: Buffer, icc: Buffer): Buffer {
  const ihdrLength = png.readUInt32BE(8)
  const ihdrEnd = 8 + 12 + ihdrLength
  const name = Buffer.from('ICC Profile\0', 'latin1')
  const data = Buffer.concat([name, Buffer.from([0]), deflateSync(icc)])

  return Buffer.concat([png.subarray(0, ihdrEnd), pngChunk('iCCP', data), png.subarray(ihdrEnd)])
}

async function sourceReference(angle: number): Promise<Buffer> {
  const meta = await sharp(SOURCE).metadata()
  const plain = await sharp(SOURCE).removeAlpha().png().toBuffer()
  const tagged = pngWithIcc(plain, meta.icc ?? Buffer.alloc(0))

  return sharp(tagged)
    .rotate(angle)
    .toColorspace('srgb')
    .withIccProfile('srgb')
    .removeAlpha()
    .raw()
    .toBuffer()
}

function meanAbsDiff(left: Buffer, right: Buffer): number {
  const stride = 4 * 97
  let total = 0
  let count = 0

  for (let index = 0; index + 2 < left.length && index + 2 < right.length; index += stride) {
    total += Math.abs((left[index] ?? 0) - (right[index] ?? 0))
    total += Math.abs((left[index + 1] ?? 0) - (right[index + 1] ?? 0))
    total += Math.abs((left[index + 2] ?? 0) - (right[index + 2] ?? 0))
    count += 3
  }

  return total / count
}

async function heicTemps(): Promise<string[]> {
  const names = await fs.readdir(STORAGE_TMP_DIR).catch(() => {
    return []
  })

  return names.filter((name) => {
    return name.startsWith('heic-') && name.endsWith('.png')
  })
}

afterAll(() => {
  vi.unstubAllEnvs()
})

describe('pngChunk', () => {
  it('writes a CRC over the chunk type and data only', () => {
    const data = Buffer.from([1, 2, 3, 4])
    const chunk = pngChunk('iCCP', data)
    const covered = Buffer.concat([Buffer.from('iCCP', 'latin1'), data])

    expect(chunk.readUInt32BE(0)).toBe(data.length)
    expect(chunk.toString('latin1', 4, 8)).toBe('iCCP')
    expect(chunk.readUInt32BE(8 + data.length)).toBe(crc32(covered) >>> 0)
  })
})

describe.skipIf(isNil(builtFfmpeg))('convertHeicToJpeg', () => {
  it('decodes a tiled P3 photo to a 4:4:4 sRGB JPEG of the header size', async () => {
    const out = await convertHeicToJpeg(P3)
    const meta = await sharp(out.bytes).metadata()

    expect(out.width).toBe(1600)
    expect(out.height).toBe(1200)
    expect(meta.format).toBe('jpeg')
    expect(meta.width).toBe(1600)
    expect(meta.height).toBe(1200)
    expect(meta.space).toBe('srgb')
    expect(meta.chromaSubsampling).toBe('4:4:4')
  })

  it('keeps colors close to the P3 source after sRGB conversion', async () => {
    const out = await convertHeicToJpeg(P3)
    const source = await sourceReference(0)
    const converted = await sharp(out.bytes).removeAlpha().raw().toBuffer()

    expect(meanAbsDiff(source, converted)).toBeLessThan(1.5)
  })

  it('applies the photo rotation and returns the rotated size', async () => {
    const out = await convertHeicToJpeg(ROTATED)
    const source = await sourceReference(270)
    const converted = await sharp(out.bytes).removeAlpha().raw().toBuffer()

    expect(out.width).toBe(1200)
    expect(out.height).toBe(1600)
    expect(meanAbsDiff(source, converted)).toBeLessThan(1.5)
  })

  it('fails with a readable message on a broken file and removes the temp file', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'heic-broken-'))
    const broken = path.join(dir, 'broken.heic')
    const bytes = await fs.readFile(P3)

    await fs.writeFile(broken, bytes.subarray(0, 12_000))

    try {
      await expect(convertHeicToJpeg(broken)).rejects.toThrow("This HEIC photo can't be read")
      expect(await heicTemps()).toEqual([])
    } finally {
      await fs.rm(dir, { recursive: true, force: true })
    }
  })
})
