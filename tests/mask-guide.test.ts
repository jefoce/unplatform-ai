import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { renderMaskGuide } from '@/server/tools/mask/guide'

import {
  countOutsideMismatch,
  createSynthetic,
  labDistanceAt,
  pixelAt,
  rawComposite,
  seamGradient,
} from './helpers/mask-synthetic'

const FIXTURES = path.join(import.meta.dirname, 'fixtures', 'mask-guide')

async function fixture(name: string): Promise<Buffer> {
  return fs.readFile(path.join(FIXTURES, name))
}

async function renderGuide(): Promise<{ source: Buffer; guide: Buffer }> {
  return renderMaskGuide({
    sourceFile: path.join(FIXTURES, 'source.png'),
    areas: [{ png: await fixture('mask-1.png'), color: '#a8ff3e' }],
  })
}

function countRedOutline(guide: Buffer): number {
  let red = 0

  for (const index of guide.keys()) {
    if (index % 4 !== 0) {
      continue
    }

    const isRed =
      (guide[index] ?? 0) > 240 && (guide[index + 1] ?? 0) < 24 && (guide[index + 2] ?? 0) < 24

    if (isRed) {
      red += 1
    }
  }

  return red
}

describe('mask guide render', () => {
  it('keeps the source size for both images', async () => {
    const meta = await sharp(await fixture('source.png')).metadata()
    const rendered = await renderGuide()
    const clean = await sharp(rendered.source).metadata()
    const guide = await sharp(rendered.guide).metadata()

    expect(clean.width).toBe(meta.width)
    expect(clean.height).toBe(meta.height)
    expect(guide.width).toBe(meta.width)
    expect(guide.height).toBe(meta.height)
  })

  it('leaves image 1 as the clean unmodified source', async () => {
    const original = await sharp(await fixture('source.png'))
      .removeAlpha()
      .raw()
      .toBuffer()

    const rendered = await renderGuide()
    const clean = await sharp(rendered.source).removeAlpha().raw().toBuffer()

    expect(clean.length).toBe(original.length)

    for (const [index, value] of clean.entries()) {
      expect(Math.abs(value - (original[index] ?? 0))).toBeLessThanOrEqual(1)
    }
  })

  it('keeps image 2 at full brightness outside the areas', async () => {
    const meta = await sharp(await fixture('source.png')).metadata()
    const width = meta.width ?? 0

    const original = await sharp(await fixture('source.png'))
      .ensureAlpha()
      .raw()
      .toBuffer()

    const rendered = await renderGuide()
    const guide = await sharp(rendered.guide).ensureAlpha().raw().toBuffer()
    const offset = (2 * width + 2) * 4

    for (const channel of [0, 1, 2]) {
      const delta = (guide[offset + channel] ?? 0) - (original[offset + channel] ?? 0)

      expect(Math.abs(delta)).toBeLessThanOrEqual(1)
    }
  })

  it('tints each area red and outlines it in red', async () => {
    const meta = await sharp(await fixture('source.png')).metadata()
    const width = meta.width ?? 0
    const height = meta.height ?? 0

    const original = await sharp(await fixture('source.png'))
      .ensureAlpha()
      .raw()
      .toBuffer()

    const rendered = await renderGuide()
    const guide = await sharp(rendered.guide).ensureAlpha().raw().toBuffer()
    const inside = (22 * width + 22) * 4

    expect(guide[inside] ?? 0).toBeGreaterThan(original[inside] ?? 0)
    expect(guide[inside + 1] ?? 0).toBeLessThan(original[inside + 1] ?? 0)
    expect(guide[inside + 2] ?? 0).toBeLessThan(original[inside + 2] ?? 0)
    expect(countRedOutline(guide)).toBeGreaterThan(0)
    expect(guide.length).toBe(width * height * 4)
  })
})

describe('mask composite for a guide run', () => {
  it('keeps an object the model drew across the box whole', async () => {
    const root = await createSynthetic()

    try {
      const composite = await rawComposite(root)
      const [r, g, b] = pixelAt(composite, 45, 64)

      expect(r - g).toBeGreaterThan(40)
      expect(r - b).toBeGreaterThan(40)
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('leaves every pixel outside the final mask byte-identical', async () => {
    const root = await createSynthetic()

    try {
      expect(await countOutsideMismatch(root)).toBe(0)
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('matches the base colour in a clean area', async () => {
    const root = await createSynthetic()

    try {
      expect(await labDistanceAt({ root, x: 16, y: 16 })).toBeLessThanOrEqual(5)
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('does not add a seam beyond the base ramp', async () => {
    const root = await createSynthetic()

    try {
      const { seam, base } = await seamGradient({ root, y: 16 })

      expect(seam).toBeLessThanOrEqual(base * 1.5 + 2)
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })
})
