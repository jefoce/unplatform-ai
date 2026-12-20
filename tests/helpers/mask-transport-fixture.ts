import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import { areaFrameFor, identityFrameFor } from '@/core/mask/frame'
import { deltaE76, rgbToLab } from '@/server/tools/mask/color-lab'
import { fitModelColour } from '@/server/tools/mask/colour-fit'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import { finalFeatherPx } from '@/server/tools/mask/final-feather'
import { readMaskAlpha, type RgbaPixels } from '@/server/tools/mask/pixels'
import { buildFinalMask } from '@/server/tools/mask/post-process'
import { blendPyramid } from '@/server/tools/mask/pyramid-blend'

import {
  baseRaw,
  CROP_DIR,
  HEIGHT,
  MASK,
  maskRaw,
  modelRaw,
  pixelAt,
  SCAN_Y,
  WIDTH,
} from './mask-seam-fixture'

const EDGE_SCAN_Y = 50
const BOX = { x: 40, y: 30, width: 80, height: 70 }

export const TRANSPORTS = ['native', 'guide', 'crop'] as const
export type TransportKind = (typeof TRANSPORTS)[number]

interface MaskSideParams {
  area: Uint8Array
  isLeft: boolean
}

async function maskSidePng(params: MaskSideParams): Promise<Buffer> {
  const { area, isLeft } = params
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)
  const midX = MASK.x + MASK.width / 2

  for (let y = MASK.y; y < MASK.y + MASK.height; y += 1) {
    for (let x = MASK.x; x < MASK.x + MASK.width; x += 1) {
      if (x < midX !== isLeft || (area[y * WIDTH + x] ?? 0) === 0) {
        continue
      }

      const offset = (y * WIDTH + x) * 4

      data[offset] = 255
      data[offset + 1] = 255
      data[offset + 2] = 255
      data[offset + 3] = 255
    }
  }

  return sharp(data, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } })
    .png()
    .toBuffer()
}

async function splitMaskPngs(root: string): Promise<Buffer[]> {
  const area = await maskRaw(root)

  return Promise.all([maskSidePng({ area, isLeft: true }), maskSidePng({ area, isLeft: false })])
}

async function compositePng(root: string, transport: TransportKind): Promise<Buffer> {
  const sourceFile = path.join(root, 'base.png')
  const modelPng = await fs.readFile(path.join(root, 'model.png'))
  const maskPng = await fs.readFile(path.join(root, 'mask.png'))

  if (transport === 'native') {
    const masks = (await splitMaskPngs(root)).map((png) => {
      return { png }
    })

    return compositeMaskResult({
      sourceFile,
      result: modelPng,
      masks,
      featherPx: 0,
      isGuide: false,
      frame: identityFrameFor({ width: WIDTH, height: HEIGHT }),
    })
  }

  if (transport === 'crop') {
    const frame = areaFrameFor({ source: { width: WIDTH, height: HEIGHT }, box: BOX })
    const requestBox = frame.box ?? BOX

    const result = await sharp(modelPng)
      .extract({
        left: requestBox.x,
        top: requestBox.y,
        width: requestBox.width,
        height: requestBox.height,
      })
      .png()
      .toBuffer()

    return compositeMaskResult({
      sourceFile,
      result,
      masks: [{ png: maskPng }],
      featherPx: 0,
      isGuide: false,
      frame,
    })
  }

  return compositeMaskResult({
    sourceFile,
    result: modelPng,
    masks: [{ png: maskPng }],
    featherPx: 0,
    isGuide: true,
  })
}

/**
 * Composite of one fixture for a transport as raw RGBA pixels.
 */
export async function compositeRawFor(root: string, transport: TransportKind): Promise<Buffer> {
  return sharp(await compositePng(root, transport))
    .ensureAlpha()
    .raw()
    .toBuffer()
}

function unionMaskAlphas(masks: readonly Uint8Array[]): Uint8Array {
  const first = masks[0]

  if (first === undefined) {
    return new Uint8Array(0)
  }

  const union = new Uint8Array(first.length)

  for (const mask of masks) {
    for (const [index, value] of mask.entries()) {
      if (value > (union[index] ?? 0)) {
        union[index] = value
      }
    }
  }

  return union
}

async function placedModel(root: string): Promise<RgbaPixels> {
  const full = await modelRaw(root)
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let y = BOX.y; y < BOX.y + BOX.height; y += 1) {
    for (let x = BOX.x; x < BOX.x + BOX.width; x += 1) {
      const offset = (y * WIDTH + x) * 4

      data[offset] = full.data[offset] ?? 0
      data[offset + 1] = full.data[offset + 1] ?? 0
      data[offset + 2] = full.data[offset + 2] ?? 0
      data[offset + 3] = 255
    }
  }

  return { data, width: WIDTH, height: HEIGHT }
}

/**
 * Composite of the raw model through the same feathered mask but with the
 * colour fit left out, the baseline every transport must improve on.
 */
export async function noFitCompositeRaw(root: string, transport: TransportKind): Promise<Buffer> {
  const source = await baseRaw(root)
  const area = await maskRaw(root)

  if (transport === 'guide') {
    const rawModel = await modelRaw(root)
    const fitted = { ...rawModel, data: Buffer.from(rawModel.data) }

    fitModelColour({ source, model: fitted, area, isFullFrame: true, isGuide: true })

    const alpha = buildFinalMask({ source, model: fitted, area, isFullFrame: true })

    return blendPyramid({ source, model: rawModel, alpha })
  }

  const model = transport === 'native' ? await modelRaw(root) : await placedModel(root)

  const maskPngs =
    transport === 'native'
      ? await splitMaskPngs(root)
      : [await fs.readFile(path.join(root, 'mask.png'))]

  const featherPx = Math.max(0, finalFeatherPx(WIDTH, HEIGHT))

  const alphas = await Promise.all(
    maskPngs.map((png) => {
      return readMaskAlpha({ png, width: WIDTH, height: HEIGHT, featherPx })
    }),
  )

  return blendPyramid({ source, model, alpha: unionMaskAlphas(alphas) })
}

/**
 * Lab difference between the two pixels straddling the hard mask edge.
 */
export function boundaryDeltaE(data: Buffer): number {
  const x = MASK.x + MASK.width - 1
  const here = pixelAt(data, x, SCAN_Y)
  const next = pixelAt(data, x + 1, SCAN_Y)

  return deltaE76(rgbToLab(here), rgbToLab(next))
}

/**
 * Mean Lab difference from the source on a scanline just inside the mask
 * edge, clear of the feather ramp and of the painted object.
 */
export function edgeColourDeltaE(data: Buffer, reference: Buffer): number {
  const edgeX = MASK.x + MASK.width - 1
  let total = 0
  let count = 0

  for (let x = edgeX - 16; x <= edgeX - 10; x += 1) {
    const here = rgbToLab(pixelAt(data, x, EDGE_SCAN_Y))
    const there = rgbToLab(pixelAt(reference, x, EDGE_SCAN_Y))

    total += deltaE76(here, there)
    count += 1
  }

  return total / count
}

async function saveSeamCrop(input: string | Buffer, out: string): Promise<void> {
  const box = { left: 80, top: 30, width: 45, height: 55 }

  await sharp(input).extract(box).resize(180, 220, { kernel: 'nearest' }).png().toFile(out)
}

/**
 * Before and after crops for one transport saved next to the other proof
 * crops so the seam colour change can be inspected by eye.
 */
export async function writeTransportProof(
  root: string,
  transport: TransportKind,
): Promise<string[]> {
  const outDir = path.join(CROP_DIR, transport)

  const paths = [
    path.join(outDir, `step1-${transport}-before.png`),
    path.join(outDir, `step1-${transport}-after.png`),
  ]

  await fs.mkdir(outDir, { recursive: true })

  const before = await noFitCompositeRaw(root, transport)

  await saveSeamCrop(
    await sharp(before, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } })
      .png()
      .toBuffer(),
    paths[0] as string,
  )

  await saveSeamCrop(await compositePng(root, transport), paths[1] as string)

  return paths
}
