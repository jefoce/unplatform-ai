import { Tensor } from 'onnxruntime-node'
import { describe, expect, it } from 'vitest'

import { handle } from '../src/server/tools/blur-background/preprocess.mjs'

const SIZE = 14

const SHAPES: Record<number, readonly (number | string)[]> = {
  3: [1, 'height', 'width'],
  4: [1, 3, 'height', 'width'],
  5: [1, 'num_images', 3, 'height', 'width'],
  6: [1, 1, 1, 3, 'height', 'width'],
}

function rgb(): Uint8Array {
  return Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255])
}

function request() {
  return {
    modelPath: '/models/depth/model.onnx',
    width: 2,
    height: 2,
    data: rgb().buffer,
    size: SIZE,
    multipleOf: SIZE,
  }
}

function fakeCore(rank: number) {
  const inputs: number[][] = []

  const session = {
    inputNames: ['pixel_values'],
    outputNames: ['predicted_depth', 'confidence', 'extrinsics', 'intrinsics'],
    inputMetadata: [{ isTensor: true, type: 'float32', shape: SHAPES[rank] ?? [] }],
    run: async (feeds: Record<string, Tensor>) => {
      const input = feeds.pixel_values

      if (input) {
        inputs.push([...input.dims])
      }

      return {
        predicted_depth: new Tensor('float32', new Float32Array(4), [1, 2, 2]),
        confidence: new Tensor('float32', new Float32Array(1), [1]),
      }
    },
  }

  const core = {
    run: async (params: { execute: (sessions: unknown[]) => Promise<unknown> }) => {
      const value = await params.execute([{ session }])

      return { value, epUsed: 'cpu' }
    },
    armIdle: () => {},
  } as unknown as Parameters<typeof handle>[0]

  return { core, inputs }
}

describe('depth input rank', () => {
  it('feeds NCHW for a rank 4 session', async () => {
    const { core, inputs } = fakeCore(4)

    await handle(core, request())

    expect(inputs).toEqual([[1, 3, SIZE, SIZE]])
  })

  it('feeds [1, 1, 3, H, W] for a rank 5 session', async () => {
    const { core, inputs } = fakeCore(5)

    await handle(core, request())

    expect(inputs).toEqual([[1, 1, 3, SIZE, SIZE]])
  })

  it.each([3, 6])('rejects a rank %i session and names the rank', async (rank) => {
    const { core } = fakeCore(rank)

    await expect(handle(core, request())).rejects.toThrow(`rank ${rank}`)
  })
})
