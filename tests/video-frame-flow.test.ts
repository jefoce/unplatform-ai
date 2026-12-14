import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { VIDEO_FRAME_WINDOW, VIDEO_RAW_BATCH_FRAMES } from '../src/core/constants'
import type { MattingExecutor } from '../src/server/tools/matting/types'
import type { FrameMode } from '../src/server/tools/video/pipeline'
import type { RawFramesEncoder } from '../src/server/tools/video/raw-frames'
import { processRawFrames } from '../src/server/tools/video/raw-matting'

const WIDTH = 4
const HEIGHT = 4
const FRAME_BYTES = WIDTH * HEIGHT * 3
const TOTAL_FRAMES = 40

interface FakeChild {
  executor: MattingExecutor
  frames: Buffer[]
  sourceBuffers: Set<ArrayBufferLike>
  maxFrames: number
  maxBuffers: number
}

/**
 * A slow child that echoes each original again.
 * The source reuses one window of buffers, so a copied frame shows up as a new
 * buffer outside the window.
 */
function createFakeChild(trackCounts: () => { decoded: number; encoded: number }): FakeChild {
  const sourceBuffers = new Set<ArrayBufferLike>()

  const frames = Array.from({ length: VIDEO_FRAME_WINDOW }, () => {
    const frame = Buffer.alloc(FRAME_BYTES)

    sourceBuffers.add(frame.buffer)

    return frame
  })

  const seen = new Set<ArrayBufferLike>()

  const state: FakeChild = {
    frames,
    maxFrames: 0,
    maxBuffers: 0,
    sourceBuffers,
    executor: {
      async modelInfo() {
        return {
          width: WIDTH,
          height: HEIGHT,
          epUsed: 'fake',
          fit: 'stretch',
          kernel: 'lanczos3',
        }
      },
      async runMask() {
        throw new Error('The frame flow does not use runMask')
      },
      async runMaskBatch() {
        throw new Error('The frame flow does not use runMaskBatch')
      },
      async runGreenBatch(params) {
        const counts = trackCounts()

        state.maxFrames = Math.max(state.maxFrames, counts.decoded - counts.encoded)

        for (const original of params.originals) {
          seen.add(original.data.buffer)
        }

        const live = new Set([...sourceBuffers, ...seen])

        state.maxBuffers = Math.max(state.maxBuffers, live.size)

        await new Promise((resolve) => {
          setTimeout(resolve, 1)
        })

        return params.originals.map(() => {
          return Buffer.alloc(FRAME_BYTES)
        })
      },
    },
  }

  return state
}

describe('video frame flow', () => {
  it('keeps the frames in flight inside the video frame window', async () => {
    const counts = { decoded: 0, encoded: 0 }

    const child = createFakeChild(() => {
      return counts
    })

    let index = 0

    async function* frames() {
      while (index < TOTAL_FRAMES) {
        const frame = child.frames[index % child.frames.length]

        if (isNil(frame)) {
          throw new Error('The fake frame window is empty')
        }

        index += 1
        counts.decoded += 1

        yield frame
      }
    }

    const encoder: RawFramesEncoder = {
      async write() {
        counts.encoded += 1
      },
      async close() {},
      async abort() {},
    }

    const mode: FrameMode = {
      isMock: false,
      mattingMock: false,
      isUpscale: false,
      isMatting: true,
      scale: 2,
      edge: 'soft',
      tilePlan: null,
      tileSize: 0,
      upscaleExecutor: null,
      mattingExecutor: child.executor,
    }

    await processRawFrames({
      frames: frames(),
      encoder,
      mode,
      width: WIDTH,
      height: HEIGHT,
      totalFrames: TOTAL_FRAMES,
      signal: AbortSignal.timeout(30_000),
      onProgress: async () => {},
    })

    expect(child.maxFrames).toBeLessThanOrEqual(VIDEO_FRAME_WINDOW)
    expect(child.maxFrames).toBeGreaterThanOrEqual(VIDEO_RAW_BATCH_FRAMES)
    expect(child.maxBuffers).toBeLessThanOrEqual(VIDEO_FRAME_WINDOW)
  })
})
