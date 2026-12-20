import 'server-only'

import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isEmpty } from 'lodash-es'

import type { MaskCompositeReport } from '@/core/mask/composite-report'
import sharp from '@/server/media/sharp'
import { compositeMaskResult } from '@/server/tools/mask/composite'

const SIDE = 2048
const MASK = { x: 500, y: 400, width: 1000, height: 1200 }
const OBJECT = { x: 540, y: 440, width: 920, height: 1120 }
const RUNS = 3

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

interface FixtureFiles {
  root: string
  sourceFile: string
  modelPng: Buffer
  maskPng: Buffer
}

interface RectParams {
  rect: Rect
  x: number
  y: number
}

interface MattingPixelSize {
  width: number
  height: number
}

interface MattingEdgeParams {
  pixels: MattingPixelSize
}

interface MattingEdgeResult {
  alpha: Float32Array
  modelId: string
}

interface PixelParams {
  source: Buffer
  model: Buffer
  mask: Buffer
  x: number
  y: number
}

interface BenchResult {
  runs: number[]
  median: number
  report: MaskCompositeReport | null
}

let fixturePromise: Promise<FixtureFiles> | null = null

function isInRect(params: RectParams): boolean {
  const { rect, x, y } = params

  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height
}

function noiseAt(x: number, y: number): number {
  return ((((x * 73856093) ^ (y * 19349663)) >>> 0) % 17) - 8
}

function writePixel(params: PixelParams): void {
  const { source, model, mask, x, y } = params
  const offset = (y * SIDE + x) * 4
  const unit = noiseAt(x, y)

  for (let channel = 0; channel < 3; channel += 1) {
    const base = 96 + channel * 24 + unit
    const isObject = isInRect({ rect: OBJECT, x, y })
    let value = 220

    if (!isObject) {
      value = Math.max(0, Math.min(255, Math.round(base * 0.84 + 22)))
    }

    source[offset + channel] = base
    model[offset + channel] = value
  }

  source[offset + 3] = 255
  model[offset + 3] = 255

  if (isInRect({ rect: MASK, x, y })) {
    mask[offset] = 255
    mask[offset + 1] = 255
    mask[offset + 2] = 255
    mask[offset + 3] = 255
  }
}

async function rawPng(data: Buffer): Promise<Buffer> {
  return sharp(data, { raw: { width: SIDE, height: SIDE, channels: 4 } })
    .png()
    .toBuffer()
}

async function makeFixture(): Promise<FixtureFiles> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-mask-bench-'))
  const source = Buffer.alloc(SIDE * SIDE * 4)
  const model = Buffer.alloc(SIDE * SIDE * 4)
  const mask = Buffer.alloc(SIDE * SIDE * 4)

  for (let y = 0; y < SIDE; y += 1) {
    for (let x = 0; x < SIDE; x += 1) {
      writePixel({ source, model, mask, x, y })
    }
  }

  const sourceFile = path.join(root, 'source.png')

  await fs.writeFile(sourceFile, await rawPng(source))

  return { root, sourceFile, modelPng: await rawPng(model), maskPng: await rawPng(mask) }
}

function loadFixture(): Promise<FixtureFiles> {
  fixturePromise ??= makeFixture()

  return fixturePromise
}

function mattingEdge(params: MattingEdgeParams): Promise<MattingEdgeResult> {
  const { pixels } = params
  const alpha = new Float32Array(pixels.width * pixels.height)

  for (let y = OBJECT.y; y < OBJECT.y + OBJECT.height; y += 1) {
    for (let x = OBJECT.x; x < OBJECT.x + OBJECT.width; x += 1) {
      alpha[y * pixels.width + x] = 1
    }
  }

  return Promise.resolve({ alpha, modelId: 'bench-matting' })
}

export async function runMaskCompositeBench(): Promise<BenchResult> {
  const fixture = await loadFixture()
  const runs: number[] = []
  let report: MaskCompositeReport | null = null

  for (let run = 0; run < RUNS; run += 1) {
    const started = performance.now()

    const png = await compositeMaskResult({
      sourceFile: fixture.sourceFile,
      result: fixture.modelPng,
      masks: [{ png: fixture.maskPng }],
      featherPx: 3,
      blending: 'natural',
      mattingEdge,
      seamExecutor: {
        run: (input) => {
          return Promise.resolve({
            data: new Uint8ClampedArray(input.image.data),
            width: input.image.width,
            height: input.image.height,
            channels: input.image.channels,
          })
        },
      },
      onMaskReport: (snapshot) => {
        report = snapshot
      },
    })

    if (isEmpty(png)) {
      throw new Error('Mask bench produced an empty PNG')
    }

    runs.push(performance.now() - started)
  }

  const sorted = [...runs].sort((first, second) => {
    return first - second
  })

  return { runs, median: sorted[Math.floor(sorted.length / 2)] ?? 0, report }
}
