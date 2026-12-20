import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { areaRingDeltaE, matchColorInArea } from '@/server/tools/mask/color-match'
import { fitModelColour } from '@/server/tools/mask/colour-fit'
import { readMaskRaw, readRgba } from '@/server/tools/mask/pixels'

import { baseRaw, modelRaw, writeFixture } from './helpers/mask-seam-fixture'

const FIXTURES = path.join(import.meta.dirname, 'fixtures', 'mask-guide')
const WIDTH = 96
const HEIGHT = 72

type Rgb = [number, number, number]

async function framedPng(background: Rgb, area: Rgb): Promise<Buffer> {
  const base = await sharp({
    create: {
      width: WIDTH,
      height: HEIGHT,
      channels: 3,
      background: { r: background[0], g: background[1], b: background[2] },
    },
  })
    .png()
    .toBuffer()

  const patch = await sharp({
    create: {
      width: 24,
      height: 20,
      channels: 3,
      background: { r: area[0], g: area[1], b: area[2] },
    },
  })
    .png()
    .toBuffer()

  return sharp(base)
    .composite([{ input: patch, top: 12, left: 10 }])
    .png()
    .toBuffer()
}

async function maskOf(): Promise<Uint8Array> {
  const png = await fs.readFile(path.join(FIXTURES, 'mask-1.png'))

  return readMaskRaw({ png, width: WIDTH, height: HEIGHT })
}

describe('mask color match', () => {
  it('brings the area mean to the reference ring', async () => {
    const reference = await readRgba(await framedPng([120, 130, 140], [120, 130, 140]))
    const target = await readRgba(await framedPng([117, 126, 147], [117, 126, 147]))
    const mask = await maskOf()

    const before = areaRingDeltaE({ reference, target, mask })

    matchColorInArea({ reference, target, mask })

    const after = areaRingDeltaE({ reference, target, mask })

    expect(before).toBeGreaterThan(3)
    expect(after).toBeLessThan(3)
    expect(after).toBeLessThan(before)
  })

  it('leaves the ring untouched', async () => {
    const reference = await readRgba(await framedPng([120, 130, 140], [120, 130, 140]))
    const encoded = await framedPng([110, 120, 160], [180, 60, 40])
    const target = await readRgba(encoded)
    const mask = await maskOf()
    const before = Buffer.from(target.data)

    matchColorInArea({ reference, target, mask })

    let differing = 0

    for (const [index, element] of mask.entries()) {
      if (element !== 0) {
        continue
      }

      const offset = index * 4

      for (let channel = 0; channel < 3; channel += 1) {
        if ((before[offset + channel] ?? 0) !== (target.data[offset + channel] ?? 0)) {
          differing += 1
          break
        }
      }
    }

    expect(differing).toBe(0)
  })

  it('lowers the area ring deltaE after a non-guide colour fit', async () => {
    const root = await writeFixture('blurred')

    try {
      const reference = await baseRaw(root)
      const raw = await modelRaw(root)
      const target = { ...raw, data: Buffer.from(raw.data) }
      const mask = new Uint8Array(reference.width * reference.height)

      for (let y = 39; y < 51; y += 1) {
        for (let x = 74; x < 86; x += 1) {
          mask[y * reference.width + x] = 255
        }
      }

      const before = areaRingDeltaE({ reference, target, mask })

      fitModelColour({
        source: reference,
        model: target,
        area: mask,
        isFullFrame: true,
        isGuide: false,
      })

      const after = areaRingDeltaE({ reference, target, mask })

      expect(before).toBeGreaterThan(3)
      expect(after).toBeLessThanOrEqual(before * 0.7)
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })
})
