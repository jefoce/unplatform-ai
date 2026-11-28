import 'server-only'

import { isNil } from 'lodash-es'

import { VIDEO_RAW_BATCH_FRAMES } from '@/core/constants'
import type { PixelBuffer } from '@/core/tools/tiling/seam'

import { prepareMattingInput } from '../matting/engine'
import { greenFrameFromMask } from '../matting/green'
import type { ContentRect } from '../matting/letterbox'
import { mockGreenFrameRgb } from './mock'
import type { FrameMode } from './pipeline'
import type { RawFramesEncoder } from './raw-frames'

export interface ProcessRawFramesParams {
  frames: AsyncIterable<Buffer>
  encoder: RawFramesEncoder
  mode: FrameMode
  width: number
  height: number
  totalFrames: number
  signal: AbortSignal
  onProgress: (progress: number) => Promise<void>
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
}

function rawFrameOf(params: RawFrameParams): PixelBuffer {
  const { frame, width, height } = params

  return {
    width,
    height,
    channels: 3,
    data: new Uint8ClampedArray(frame),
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

async function flushMattingBatch(params: FlushRawBatchParams): Promise<void> {
  const { batch, mode, encoder } = params

  if (mode.mattingMock) {
    for (const original of batch.originals) {
      await encoder.write(mockGreenFrameRgb(original))
    }

    return
  }

  const executor = mode.mattingExecutor

  if (isNil(executor)) {
    throw new Error('The matting executor is missing')
  }

  const model = await executor.modelInfo()
  const masks = await executor.runMaskBatch(batch.modelInputs)

  for (const [index, mask] of masks.entries()) {
    const original = batch.originals[index]
    const content = batch.contents[index] ?? null

    if (isNil(original)) {
      throw new Error('The matting batch returned a mask for an unknown frame')
    }

    const frame = await greenFrameFromMask({
      original,
      model,
      mask,
      content,
      edge: mode.edge,
    })

    await encoder.write(frame)
  }
}

/**
 * Decodes, matters and encodes one video without per-frame image files.
 * Returns the provider the engine used, or mock.
 */
export async function processRawFrames(params: ProcessRawFramesParams): Promise<string | null> {
  const { frames, encoder, mode, width, height, totalFrames, signal, onProgress } = params
  let batch: RawBatch = { originals: [], modelInputs: [], contents: [] }
  let done = 0

  for await (const frame of frames) {
    signal.throwIfAborted()

    batch = {
      ...batch,
      originals: [...batch.originals, rawFrameOf({ frame, width, height })],
    }

    if (batch.originals.length < VIDEO_RAW_BATCH_FRAMES) {
      continue
    }

    const prepared = await prepareRawBatch({ originals: batch.originals, mode })

    await flushMattingBatch({ batch: prepared, mode, encoder })

    done += prepared.originals.length
    batch = { originals: [], modelInputs: [], contents: [] }

    await onProgress(Math.round((done / totalFrames) * FRAME_PROGRESS_MAX))
  }

  if (batch.originals.length > 0) {
    const prepared = await prepareRawBatch({ originals: batch.originals, mode })

    await flushMattingBatch({ batch: prepared, mode, encoder })

    done += prepared.originals.length
  }

  await onProgress(Math.round((done / totalFrames) * FRAME_PROGRESS_MAX))

  const executor = mode.mattingExecutor

  if (mode.mattingMock || isNil(executor)) {
    if (mode.mattingMock) {
      return 'mock'
    }

    return null
  }

  const model = await executor.modelInfo()

  return model.epUsed
}

/**
 * Progress ceiling for frame work, the rest belongs to the encoder.
 */
const FRAME_PROGRESS_MAX = 80
