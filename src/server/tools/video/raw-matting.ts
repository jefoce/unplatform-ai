import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { VIDEO_RAW_BATCH_FRAMES } from '@/core/constants'
import { etaSecondsOf } from '@/core/progress'
import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'

import { prepareMattingInput } from '../matting/engine'
import type { ContentRect } from '../matting/letterbox'
import { mockGreenFrameRgb } from './mock'
import type { FrameMode, FrameProgress } from './pipeline'
import type { RawFramesEncoder } from './raw-frames'

export interface ProcessRawFramesParams {
  frames: AsyncIterable<Buffer>
  encoder: RawFramesEncoder
  mode: FrameMode
  width: number
  height: number
  totalFrames: number
  signal: AbortSignal
  onProgress: FrameProgress
}

interface RawFrameParams {
  frame: Buffer
  width: number
  height: number
}

interface RawBatch {
  originals: PixelBuffer[]
  modelInputs: PixelBuffer[]
  contents: (ContentRect | null)[]
}

interface PrepareRawBatchParams {
  originals: PixelBuffer[]
  mode: FrameMode
}

interface FlushRawBatchParams {
  batch: RawBatch
  mode: FrameMode
  encoder: RawFramesEncoder
  signal: AbortSignal
}

function rawFrameOf(params: RawFrameParams): PixelBuffer {
  const { frame, width, height } = params
  const data = new Uint8ClampedArray(frame.buffer, frame.byteOffset, frame.byteLength)

  return {
    width,
    height,
    channels: 3,
    data,
  }
}

async function prepareRawBatch(params: PrepareRawBatchParams): Promise<RawBatch> {
  const { originals, mode } = params
  const executor = mode.mattingExecutor

  if (mode.mattingMock || isNil(executor)) {
    return { originals, modelInputs: [], contents: [] }
  }

  const model = await executor.modelInfo()

  const inputs = await Promise.all(
    originals.map((buffer) => {
      return prepareMattingInput({ buffer, model })
    }),
  )

  return {
    originals,
    modelInputs: inputs.map((input) => {
      return input.buffer
    }),
    contents: inputs.map((input) => {
      return input.content
    }),
  }
}

async function flushMattingBatch(params: FlushRawBatchParams): Promise<number> {
  const { batch, mode, encoder, signal } = params

  if (mode.mattingMock) {
    let written = 0

    for (const original of batch.originals) {
      await encoder.write(mockGreenFrameRgb(original))
      written += 1
    }

    return written
  }

  const executor = mode.mattingExecutor

  if (isNil(executor)) {
    throw new Error('The matting executor is missing')
  }

  const model = await executor.modelInfo()

  if (isNil(executor.runGreenBatch)) {
    throw new Error('The matting executor cannot composite the green screen')
  }

  const frames = await executor.runGreenBatch({
    originals: batch.originals,
    inputs: batch.modelInputs,
    model,
    contents: batch.contents,
    edge: mode.edge,
    signal,
  })

  let written = 0

  try {
    for (const frame of frames) {
      await encoder.write(frame)
      written += 1
    }

    return written
  } finally {
    frames.length = 0
  }
}

interface AssertRawFrameCountsParams {
  decoded: number
  encoded: number
  totalFrames: number
}

/**
 * Fails a raw run that decoded another number of frames than the source has, or lost one
 * on the way out. One frame of slack absorbs a rounding difference of the container.
 */
export function assertRawFrameCounts(params: AssertRawFrameCountsParams): void {
  const { decoded, encoded, totalFrames } = params

  if (decoded === 0) {
    throw new Error('The video decode produced no frames')
  }

  if (Math.abs(decoded - totalFrames) > 1) {
    throw new Error(`Decoded ${String(decoded)} frames, expected ${String(totalFrames)}`)
  }

  // Every decoded frame gives one frame, so here nothing may be missing.
  if (encoded !== decoded) {
    throw new Error(`Encoded ${String(encoded)} frames, expected ${String(decoded)}`)
  }
}

/**
 * Decodes, matters and encodes one video without per-frame image files.
 * Returns the provider the engine used, or mock.
 */
export async function processRawFrames(params: ProcessRawFramesParams): Promise<string | null> {
  const { frames, encoder, mode, width, height, totalFrames, signal, onProgress } = params
  const startedAt = Date.now()
  let batch: RawBatch = { originals: [], modelInputs: [], contents: [] }
  let done = 0
  let decoded = 0
  let encoded = 0

  try {
    for await (const frame of frames) {
      signal.throwIfAborted()
      decoded += 1

      batch = {
        ...batch,
        originals: [...batch.originals, rawFrameOf({ frame, width, height })],
      }

      if (batch.originals.length < VIDEO_RAW_BATCH_FRAMES) {
        continue
      }

      const prepared = await prepareRawBatch({ originals: batch.originals, mode })

      encoded += await flushMattingBatch({ batch: prepared, mode, encoder, signal })

      done += prepared.originals.length
      batch = { originals: [], modelInputs: [], contents: [] }

      const etaSeconds = etaSecondsOf({
        done,
        total: totalFrames,
        elapsedMs: Date.now() - startedAt,
      })

      await onProgress(Math.round((done / totalFrames) * FRAME_PROGRESS_MAX), etaSeconds)
    }

    if (!isEmpty(batch.originals)) {
      const prepared = await prepareRawBatch({ originals: batch.originals, mode })

      encoded += await flushMattingBatch({ batch: prepared, mode, encoder, signal })

      done += prepared.originals.length
    }

    const etaSeconds = etaSecondsOf({ done, total: totalFrames, elapsedMs: Date.now() - startedAt })

    await onProgress(Math.round((done / totalFrames) * FRAME_PROGRESS_MAX), etaSeconds)
    assertRawFrameCounts({ decoded, encoded, totalFrames })

    const executor = mode.mattingExecutor

    if (mode.mattingMock || isNil(executor)) {
      if (mode.mattingMock) {
        return 'mock'
      }

      return null
    }

    const model = await executor.modelInfo()

    return model.epUsed
  } finally {
    batch = { originals: [], modelInputs: [], contents: [] }
  }
}

/**
 * Progress ceiling for frame work, the rest belongs to the encoder.
 */
const FRAME_PROGRESS_MAX = 80
