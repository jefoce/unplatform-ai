import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { compositeGuideResult, compositeMaskResult } from '@/server/tools/mask/composite'
import { renderMaskGuide } from '@/server/tools/mask/guide'
import { prefillSource } from '@/server/tools/mask/prefill'

const FIXTURES = path.join(import.meta.dirname, 'fixtures', 'mask-guide')

async function fixture(name: string): Promise<Buffer> {
  return fs.readFile(path.join(FIXTURES, name))
}

async function maskRawOf(name: string, width: number, height: number): Promise<Buffer> {
  return sharp(await fixture(name))
    .resize(width, height, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer()
}

interface DiffcountParams {
  original: Buffer
  composite: Buffer
  masks: readonly Buffer[]
  width: number
  height: number
}

function countDifferingOutside(params: DiffcountParams): number {
  const { original, composite, masks, width, height } = params
  let differing = 0

  for (let index = 0; index < width * height; index += 1) {
    const isInside = masks.some((mask) => {
      return (mask[index] ?? 0) > 0
    })

    if (isInside) {
      continue
    }

    const offset = index * 4

    for (let channel = 0; channel < 4; channel += 1) {
      if ((original[offset + channel] ?? 0) !== (composite[offset + channel] ?? 0)) {
        differing += 1
        break
      }
    }
  }

  return differing
}

async function solidPng(width: number, height: number, rgb: [number, number, number]) {
  return sharp({
    create: { width, height, channels: 3, background: { r: rgb[0], g: rgb[1], b: rgb[2] } },
  })
    .png()
    .toBuffer()
}

describe('mask guide render', () => {
  it('matches the stored hash', async () => {
    const { guide } = await renderMaskGuide({
      sourceFile: path.join(FIXTURES, 'source.png'),
      areas: [
        { png: await fixture('mask-1.png'), color: '#a8ff3e', refFile: null },
        { png: await fixture('mask-2.png'), color: '#5cc8ff', refFile: null },
      ],
    })

    const hash = createHash('sha256').update(guide).digest('hex')
    const hashPath = path.join(FIXTURES, 'hash.json')

    const stored = JSON.parse(await fs.readFile(hashPath, 'utf8')) as { sha256: string }

    expect(hash).toBe(stored.sha256)
  })

  it('keeps the source size for both images', async () => {
    const source = await fixture('source.png')
    const meta = await sharp(source).metadata()

    const rendered = await renderMaskGuide({
      sourceFile: path.join(FIXTURES, 'source.png'),
      areas: [{ png: await fixture('mask-1.png'), color: '#a8ff3e', refFile: null }],
    })

    const prefilled = await sharp(rendered.prefilled).metadata()
    const guide = await sharp(rendered.guide).metadata()

    expect(prefilled.width).toBe(meta.width)
    expect(prefilled.height).toBe(meta.height)
    expect(guide.width).toBe(meta.width)
    expect(guide.height).toBe(meta.height)
  })

  it('dims the source outside the areas to 40%', async () => {
    const source = await fixture('source.png')
    const meta = await sharp(source).metadata()
    const width = meta.width ?? 0
    const height = meta.height ?? 0

    const { guide } = await renderMaskGuide({
      sourceFile: path.join(FIXTURES, 'source.png'),
      areas: [{ png: await fixture('mask-1.png'), color: '#a8ff3e', refFile: null }],
    })

    const original = await sharp(source).ensureAlpha().raw().toBuffer()
    const dimmed = await sharp(guide).ensureAlpha().raw().toBuffer()

    const corners: [number, number][] = [
      [2, 2],
      [width - 3, 2],
      [2, height - 3],
      [width - 3, height - 3],
    ]

    for (const [x, y] of corners) {
      const offset = (y * width + x) * 4

      for (let channel = 0; channel < 3; channel += 1) {
        const expected = Math.round((original[offset + channel] ?? 0) * 0.4)

        expect(Math.abs((dimmed[offset + channel] ?? 0) - expected)).toBeLessThanOrEqual(1)
      }
    }
  })
})

describe('mask prefill', () => {
  it('fills an area with the center crop of its ref', async () => {
    const source = await fixture('source.png')
    const meta = await sharp(source).metadata()
    const width = meta.width ?? 0
    const height = meta.height ?? 0
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-prefill-'))
    const refFile = path.join(dir, 'ref.png')

    await fs.writeFile(refFile, await solidPng(width * 2, height * 2, [40, 80, 200]))

    const prefilled = await prefillSource({
      sourceFile: path.join(FIXTURES, 'source.png'),
      areas: [{ png: await fixture('mask-1.png'), refFile }],
    })

    const { data } = await sharp(prefilled)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    const mask = await maskRawOf('mask-1.png', width, height)
    const offset = (22 * width + 22) * 4

    expect(mask[22 * width + 22]).toBe(255)
    expect([...data.subarray(offset, offset + 3)]).toEqual([40, 80, 200])

    await fs.rm(dir, { recursive: true, force: true })
  })

  it('keeps the source outside the areas', async () => {
    const source = await fixture('source.png')
    const meta = await sharp(source).metadata()
    const width = meta.width ?? 0
    const height = meta.height ?? 0
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-prefill-'))
    const refFile = path.join(dir, 'ref.png')

    await fs.writeFile(refFile, await solidPng(width, height, [40, 80, 200]))

    const prefilled = await prefillSource({
      sourceFile: path.join(FIXTURES, 'source.png'),
      areas: [{ png: await fixture('mask-1.png'), refFile }],
    })

    const original = await sharp(source).ensureAlpha().raw().toBuffer()
    const data = await sharp(prefilled).ensureAlpha().raw().toBuffer()
    const mask = await maskRawOf('mask-1.png', width, height)

    const diff = countDifferingOutside({ original, composite: data, masks: [mask], width, height })

    expect(diff).toBe(0)

    await fs.rm(dir, { recursive: true, force: true })
  })
})

async function sourceSize(): Promise<{ width: number; height: number }> {
  const meta = await sharp(await fixture('source.png')).metadata()

  return { width: meta.width ?? 0, height: meta.height ?? 0 }
}

async function redPng(size: { width: number; height: number }): Promise<Buffer> {
  return sharp({
    create: {
      width: size.width,
      height: size.height,
      channels: 4,
      background: { r: 255, g: 0, b: 0, alpha: 1 },
    },
  })
    .png()
    .toBuffer()
}

async function unionMaskRaws(size: { width: number; height: number }): Promise<Buffer[]> {
  return Promise.all([
    maskRawOf('mask-1.png', size.width, size.height),
    maskRawOf('mask-2.png', size.width, size.height),
  ])
}

describe('mask composite', () => {
  it('leaves every pixel outside the masks byte-identical', async () => {
    const source = await fixture('source.png')
    const size = await sourceSize()
    const result = await redPng(size)

    const composite = await compositeMaskResult({
      sourceFile: path.join(FIXTURES, 'source.png'),
      result,
      masks: [{ png: await fixture('mask-1.png') }, { png: await fixture('mask-2.png') }],
      featherPx: 0,
    })

    const originalRaw = await sharp(source).ensureAlpha().raw().toBuffer()
    const compositeRaw = await sharp(composite).ensureAlpha().raw().toBuffer()
    const masks = await unionMaskRaws(size)

    const differing = countDifferingOutside({
      original: originalRaw,
      composite: compositeRaw,
      masks,
      width: size.width,
      height: size.height,
    })

    expect(differing).toBe(0)
  })

  it('paints the result inside the mask', async () => {
    const source = await fixture('source.png')
    const meta = await sharp(source).metadata()
    const width = meta.width ?? 0
    const height = meta.height ?? 0

    const result = await sharp({
      create: { width, height, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } },
    })
      .png()
      .toBuffer()

    const composite = await compositeMaskResult({
      sourceFile: path.join(FIXTURES, 'source.png'),
      result,
      masks: [{ png: await fixture('mask-1.png') }],
      featherPx: 0,
    })

    const { data } = await sharp(composite).ensureAlpha().raw().toBuffer({
      resolveWithObject: true,
    })

    const offset = (14 * width + 12) * 4

    expect([...data.subarray(offset, offset + 3)]).toEqual([255, 0, 0])
  })

  it('leaves guide pixels outside the union byte-identical', async () => {
    const source = await fixture('source.png')
    const meta = await sharp(source).metadata()
    const width = meta.width ?? 0
    const height = meta.height ?? 0

    const result = await sharp({
      create: { width, height, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } },
    })
      .png()
      .toBuffer()

    const composite = await compositeGuideResult({
      source,
      result,
      masks: [{ png: await fixture('mask-1.png') }, { png: await fixture('mask-2.png') }],
    })

    const originalRaw = await sharp(source).ensureAlpha().raw().toBuffer()
    const compositeRaw = await sharp(composite).ensureAlpha().raw().toBuffer()

    const masks = await Promise.all([
      maskRawOf('mask-1.png', width, height),
      maskRawOf('mask-2.png', width, height),
    ])

    const differing = countDifferingOutside({
      original: originalRaw,
      composite: compositeRaw,
      masks,
      width,
      height,
    })

    expect(differing).toBe(0)
  })
})
