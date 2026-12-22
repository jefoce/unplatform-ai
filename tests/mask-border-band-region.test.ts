import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import { alphaSupportBox, maskBorderDistances } from '@/server/tools/mask/border-distance'
import { maskBorderBandPx } from '@/server/tools/mask/border-mix'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import type { FinalMaskDebug } from '@/server/tools/mask/post-process'

const WIDTH = 640
const HEIGHT = 640
const MASK_LEFT = 120
const MASK_TOP = 120
const MASK_SIZE = 400
const BAR_START = 20
const BAR_END = 620
const BAR_THICKNESS = 40
const BAR_OFFSET = 300
const SOURCE_COLOR = [70, 80, 90, 255] as const
const MODEL_COLOR = [240, 40, 40, 255] as const

interface PointParams {
  x: number
  y: number
}

interface RawImage {
  data: Buffer
  width: number
  height: number
}

interface CompositeRun {
  png: Buffer
  debug: FinalMaskDebug | null
}

interface BandChangeCheckParams {
  simple: RawImage
  natural: RawImage
  debug: FinalMaskDebug
}

interface BoxDistances {
  left: number
  top: number
  width: number
  height: number
  distances: Float64Array
}

function insideRect(params: PointParams): boolean {
  const { x, y } = params

  return x >= MASK_LEFT && x < MASK_LEFT + MASK_SIZE && y >= MASK_TOP && y < MASK_TOP + MASK_SIZE
}

async function encodeRaw(data: Buffer): Promise<Buffer> {
  return sharp(data, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } })
    .png()
    .toBuffer()
}

async function sourceLayer(): Promise<Buffer> {
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let index = 0; index < WIDTH * HEIGHT; index += 1) {
    data.set(SOURCE_COLOR, index * 4)
  }

  return encodeRaw(data)
}

function isInCross(x: number, y: number): boolean {
  const isHorizontal =
    y >= BAR_OFFSET && y < BAR_OFFSET + BAR_THICKNESS && x >= BAR_START && x < BAR_END

  const isVertical =
    x >= BAR_OFFSET && x < BAR_OFFSET + BAR_THICKNESS && y >= BAR_START && y < BAR_END

  return isHorizontal || isVertical
}

async function modelLayer(): Promise<Buffer> {
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const offset = (y * WIDTH + x) * 4
      const color = isInCross(x, y) ? MODEL_COLOR : SOURCE_COLOR

      data.set(color, offset)
    }
  }

  return encodeRaw(data)
}

async function maskLayer(): Promise<Buffer> {
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      if (!insideRect({ x, y })) {
        continue
      }

      const offset = (y * WIDTH + x) * 4

      data[offset] = 255
      data[offset + 1] = 255
      data[offset + 2] = 255
      data[offset + 3] = 255
    }
  }

  return encodeRaw(data)
}

async function createFixture(): Promise<{ root: string; mask: Buffer }> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mask-border-band-region-'))
  const mask = await maskLayer()

  await fs.writeFile(path.join(root, 'source.png'), await sourceLayer())
  await fs.writeFile(path.join(root, 'result.png'), await modelLayer())
  await fs.writeFile(path.join(root, 'mask.png'), mask)

  return { root, mask }
}

async function runComposite(
  root: string,
  mask: Buffer,
  blending: 'natural' | 'simple',
): Promise<CompositeRun> {
  let debug: FinalMaskDebug | null = null

  const png = await compositeMaskResult({
    sourceFile: path.join(root, 'source.png'),
    result: await fs.readFile(path.join(root, 'result.png')),
    masks: [{ png: mask }],
    featherPx: 0,
    isGuide: true,
    frame: {
      mode: 'full-frame',
      sourceWidth: WIDTH,
      sourceHeight: HEIGHT,
      frameWidth: WIDTH,
      frameHeight: HEIGHT,
      padX: 0,
      padY: 0,
      box: null,
    },
    blending,
    onMaskDebug: (snapshot) => {
      debug = snapshot
    },
  })

  return { png, debug }
}

async function rawImage(png: Buffer): Promise<RawImage> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })

  return { data, width: info.width, height: info.height }
}

function boxDistances(alpha: Uint8Array): BoxDistances {
  const box = alphaSupportBox({ alpha, width: WIDTH, height: HEIGHT })

  if (box === null) {
    throw new Error('alpha support is empty')
  }

  return {
    left: box.left,
    top: box.top,
    width: box.width,
    height: box.height,
    distances: maskBorderDistances({ alpha, width: WIDTH, height: HEIGHT, box }),
  }
}

function isChangedPixel(simple: RawImage, natural: RawImage, offset: number): boolean {
  for (let channel = 0; channel < 3; channel += 1) {
    if ((simple.data[offset + channel] ?? 0) !== (natural.data[offset + channel] ?? 0)) {
      return true
    }
  }

  return false
}

function measureBandChanges(params: BandChangeCheckParams): number {
  const { simple, natural, debug } = params
  const geometry = boxDistances(debug.alpha)
  let maxChangedDistance = 0

  for (let y = geometry.top; y < geometry.top + geometry.height; y += 1) {
    for (let x = geometry.left; x < geometry.left + geometry.width; x += 1) {
      const index = y * WIDTH + x
      const offset = index * 4

      if ((debug.alpha[index] ?? 0) === 0) {
        continue
      }

      if (!isChangedPixel(simple, natural, offset)) {
        continue
      }

      const distance =
        geometry.distances[(y - geometry.top) * geometry.width + (x - geometry.left)] ?? 0

      maxChangedDistance = Math.max(maxChangedDistance, distance)
    }
  }

  return maxChangedDistance
}

describe('Natural border band width', () => {
  it('sizes the band from the grown region short side, not the hard mask box', async () => {
    const { root, mask } = await createFixture()
    const simple = await runComposite(root, mask, 'simple')
    const natural = await runComposite(root, mask, 'natural')
    const debug = natural.debug

    expect(debug).not.toBeNull()

    if (debug === null) {
      return
    }

    const regionBox = alphaSupportBox({ alpha: debug.region, width: WIDTH, height: HEIGHT })
    const alphaBox = alphaSupportBox({ alpha: debug.alpha, width: WIDTH, height: HEIGHT })

    expect(regionBox).not.toBeNull()
    expect(alphaBox).not.toBeNull()

    if (regionBox === null || alphaBox === null) {
      return
    }

    const regionShortSide = Math.min(regionBox.width, regionBox.height)
    const alphaShortSide = Math.min(alphaBox.width, alphaBox.height)
    const hardShortSide = MASK_SIZE
    const regionBandPx = maskBorderBandPx({ shortSide: regionShortSide, marginPx: debug.marginPx })
    const hardBandPx = maskBorderBandPx({ shortSide: hardShortSide, marginPx: debug.marginPx })

    expect(regionShortSide).toBe(605)
    expect(hardShortSide).toBe(400)
    expect(regionBandPx).toBe(18)
    expect(hardBandPx).toBe(16)
    expect(alphaShortSide).toBeGreaterThanOrEqual(regionShortSide)

    const maxChangedDistance = measureBandChanges({
      simple: await rawImage(simple.png),
      natural: await rawImage(natural.png),
      debug,
    })

    expect(maxChangedDistance).toBeLessThan(regionBandPx)
    expect(maxChangedDistance).toBeGreaterThanOrEqual(hardBandPx)
  }, 60_000)
})
