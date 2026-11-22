import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { compositeMaskResult } from '@/server/tools/mask/composite'
import { renderMaskGuide } from '@/server/tools/mask/guide'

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

describe('mask guide render', () => {
  it('matches the stored hash', async () => {
    const guide = await renderMaskGuide({
      sourceFile: path.join(FIXTURES, 'source.png'),
      masks: [
        { png: await fixture('mask-1.png'), color: '#a8ff3e' },
        { png: await fixture('mask-2.png'), color: '#5cc8ff' },
      ],
    })

    const hash = createHash('sha256').update(guide).digest('hex')
    const hashPath = path.join(FIXTURES, 'hash.json')

    const stored = JSON.parse(await fs.readFile(hashPath, 'utf8')) as { sha256: string }

    expect(hash).toBe(stored.sha256)
  })

  it('keeps the source size', async () => {
    const source = await fixture('source.png')
    const meta = await sharp(source).metadata()

    const guide = await renderMaskGuide({
      sourceFile: path.join(FIXTURES, 'source.png'),
      masks: [{ png: await fixture('mask-1.png'), color: '#a8ff3e' }],
    })

    const rendered = await sharp(guide).metadata()

    expect(rendered.width).toBe(meta.width)
    expect(rendered.height).toBe(meta.height)
  })
})

describe('mask composite', () => {
  it('leaves every pixel outside the masks byte-identical', async () => {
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
      masks: [{ png: await fixture('mask-1.png') }, { png: await fixture('mask-2.png') }],
      featherPx: 0,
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
})
