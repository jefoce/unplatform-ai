import 'server-only'

import { setTimeout as delay } from 'node:timers/promises'

import { isNil } from 'lodash-es'

import { etaSecondsOf } from '@/core/progress'
import {
  axisWeights,
  blendTiles,
  type PixelBuffer,
  type WeightedTile,
} from '@/core/tools/tiling/seam'
import type { TilePlan, TileRect, UpscaleScale } from '@/core/tools/tiling/tile-plan'

import type { TileExecutor } from '../upscale/engine'
import { mockExecutor } from '../upscale/mock'
import { createFrameStore, type FrameStore } from './frame-store'
import type { FrameMode, FrameProgress } from './pipeline'
import type { RawFramesEncoder } from './raw-frames'
import { assertRawFrameCounts } from './raw-matting'

// Frame work ends below 100 so encode and publish still move the bar.
const FRAME_PROGRESS_MAX = 80

// Baseline mock pacing, the E2E frame hold replaces it and the budget caps it.
const MOCK_PROGRESS_STEP_MS = 10

const MOCK_PROGRESS_MAX_MS = 8_000

interface UpscaleRawFrameParams {
  frame: Buffer
  width: number
  height: number
  scale: UpscaleScale
  executor: TileExecutor
  plan: TilePlan
  signal: AbortSignal
}

interface TileOutputCheck {
  output: PixelBuffer
  width: number
  height: number
  channels: 3 | 4
}

function cropBuffer(source: PixelBuffer, rect: TileRect): PixelBuffer {
  const { channels } = source
  const data = new Uint8ClampedArray(rect.width * rect.height * channels)
  const rowBytes = rect.width * channels

  for (let y = 0; y < rect.height; y += 1) {
    const from = ((rect.y + y) * source.width + rect.x) * channels

    data.set(source.data.subarray(from, from + rowBytes), y * rowBytes)
  }

  return { width: rect.width, height: rect.height, channels, data }
}

function assertTileOutput(params: TileOutputCheck): void {
  const { output, width, height, channels } = params

  if (output.width !== width || output.height !== height || output.channels !== channels) {
    throw new Error('Executor returned a tile of the wrong size')
  }
}

/**
 * Upscales one rgb24 frame through the same tile plan the image path uses.
 * The result stays rgb24 so it can be written to the encoder without a PNG.
 */
async function upscaleRawFrame(params: UpscaleRawFrameParams): Promise<Buffer> {
  const { frame, width, height, scale, executor, plan, signal } = params

  const buffer: PixelBuffer = {
    width,
    height,
    channels: 3,
    data: new Uint8ClampedArray(frame),
  }

  const weighted: WeightedTile[] = []

  for (const tile of plan.tiles) {
    signal.throwIfAborted()

    const column = plan.columns[tile.column]
    const row = plan.rows[tile.row]

    if (isNil(column) || isNil(row)) {
      throw new Error('Tile plan index out of range')
    }

    const input = cropBuffer(buffer, tile.source)
    const output = await executor.runTile(input, { scale, signal })

    assertTileOutput({
      output,
      width: tile.dest.width,
      height: tile.dest.height,
      channels: buffer.channels,
    })

    weighted.push({
      buffer: output,
      dest: tile.dest,
      weightsX: axisWeights(column, scale),
      weightsY: axisWeights(row, scale),
    })
  }

  const blended = blendTiles({
    width: plan.sourceWidth * scale,
    height: plan.sourceHeight * scale,
    channels: buffer.channels,
    tiles: weighted,
  })

  return Buffer.from(blended.data.buffer, blended.data.byteOffset, blended.data.byteLength)
}

export interface ProcessRawUpscaleParams {
  frames: AsyncIterable<Buffer>
  encoder: RawFramesEncoder
  mode: FrameMode
  width: number
  height: number
  totalFrames: number
  budgetBytes: number
  spillDir: string
  signal: AbortSignal
  onProgress: FrameProgress
}

// E2E slows the mock copy so the row shows more than one percent.
function mockFrameHoldMs(): number {
  if (process.env.E2E !== '1') {
    return 0
  }

  const value = Number(process.env.E2E_TOOL_FRAME_HOLD_MS)

  if (!Number.isFinite(value) || value <= 0) {
    return 0
  }

  return value
}

interface MockUpscaleProgressParams {
  totalFrames: number
  signal: AbortSignal
  onProgress: FrameProgress
}

/**
 * Emits the same percent sequence a real frame loop would.
 * No frame work runs, so the E2E frame hold bounds the pacing.
 */
export async function emitMockUpscaleProgress(params: MockUpscaleProgressParams): Promise<void> {
  const { totalFrames, signal, onProgress } = params
  const frameHoldMs = mockFrameHoldMs()
  const stepMs = frameHoldMs > 0 ? frameHoldMs : MOCK_PROGRESS_STEP_MS
  const steps = Math.max(2, Math.min(totalFrames, Math.floor(MOCK_PROGRESS_MAX_MS / stepMs)))
  const startedAt = Date.now()

  for (let step = 1; step <= steps; step += 1) {
    signal.throwIfAborted()

    const done = Math.round((step / steps) * totalFrames)

    const etaSeconds = etaSecondsOf({
      done,
      total: totalFrames,
      elapsedMs: Date.now() - startedAt,
    })

    await onProgress(Math.round((done / totalFrames) * FRAME_PROGRESS_MAX), etaSeconds)

    if (step < steps) {
      await delay(stepMs)
    }
  }

  await onProgress(FRAME_PROGRESS_MAX, null)
}

/**
 * Streams decoded frames through the upscale step and into the encoder.
 * One frame is held at a time, so the decoder back-pressures on the encoder.
 */
export async function processRawUpscale(params: ProcessRawUpscaleParams): Promise<void> {
  const {
    frames,
    encoder,
    mode,
    width,
    height,
    totalFrames,
    budgetBytes,
    spillDir,
    signal,
    onProgress,
  } = params

  const store = createFrameStore({ dir: spillDir, budgetBytes })
  let frameHoldMs = 0

  if (mode.isMock) {
    frameHoldMs = mockFrameHoldMs()
  }

  const startedAt = Date.now()
  let decoded = 0
  let encoded = 0

  try {
    for await (const frame of frames) {
      signal.throwIfAborted()
      await writeUpscaledFrame({ store, frame, mode, encoder, width, height, signal })
      encoded += 1
      decoded += 1

      const etaSeconds = etaSecondsOf({
        done: encoded,
        total: totalFrames,
        elapsedMs: Date.now() - startedAt,
      })

      await onProgress(Math.round((encoded / totalFrames) * FRAME_PROGRESS_MAX), etaSeconds)

      if (frameHoldMs > 0) {
        await delay(frameHoldMs)
      }
    }

    assertRawFrameCounts({ decoded, encoded, totalFrames })
    await onProgress(FRAME_PROGRESS_MAX, null)
  } finally {
    await store.clear()
  }
}

interface WriteUpscaledFrameParams {
  store: FrameStore
  frame: Buffer
  mode: FrameMode
  encoder: RawFramesEncoder
  width: number
  height: number
  signal: AbortSignal
}

interface MockScaleRawFrameParams {
  data: Buffer
  width: number
  height: number
  scale: UpscaleScale
  signal: AbortSignal
}

// The mock copies frames, so scale them to keep the saved size at source * scale.
async function mockScaleRawFrame(params: MockScaleRawFrameParams): Promise<Buffer> {
  const { data, width, height, scale, signal } = params

  const scaled = await mockExecutor.runTile(
    { width, height, channels: 3, data: new Uint8ClampedArray(data) },
    { scale, signal },
  )

  return Buffer.from(scaled.data.buffer, scaled.data.byteOffset, scaled.data.byteLength)
}

async function writeUpscaledFrame(params: WriteUpscaledFrameParams): Promise<void> {
  const { store, frame, mode, encoder, width, height, signal } = params
  const stored = await store.put(frame)

  try {
    const data = await store.take(stored)
    let output = data

    if (mode.isMock && mode.isUpscale) {
      output = await mockScaleRawFrame({ data, width, height, scale: mode.scale, signal })
    } else if (!mode.isMock) {
      output = await upscaleFrame({ mode, data, width, height, signal })
    }

    await encoder.write(output)
  } finally {
    await store.drop(stored)
  }
}

interface UpscaleFrameParams {
  mode: FrameMode
  data: Buffer
  width: number
  height: number
  signal: AbortSignal
}

async function upscaleFrame(params: UpscaleFrameParams): Promise<Buffer> {
  const { mode, data, width, height, signal } = params

  if (!mode.isUpscale) {
    throw new Error('Only upscale frames use the image loop')
  }

  if (isNil(mode.upscaleExecutor)) {
    throw new Error('Upscale executor is missing')
  }

  if (isNil(mode.tilePlan)) {
    throw new Error('Upscale tile plan is missing')
  }

  return upscaleRawFrame({
    frame: data,
    width,
    height,
    scale: mode.scale,
    executor: mode.upscaleExecutor,
    plan: mode.tilePlan,
    signal,
  })
}
