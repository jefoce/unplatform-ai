import * as ort from 'onnxruntime-node'
import { describe, expect, it, vi } from 'vitest'

import { createOnnxSessionServer, createTensorCache } from '@/server/tools/onnx/session-server.mjs'

function tinyTensor(): ort.Tensor {
  return new ort.Tensor('float32', new Float32Array(4), [1, 1, 2, 2])
}

describe('createTensorCache', () => {
  it('builds once per key and never for a repeat key', () => {
    const cache = createTensorCache()
    const build = vi.fn(tinyTensor)

    const first = cache.get('source-a', build)
    const second = cache.get('source-a', build)

    expect(second).toBe(first)
    expect(build).toHaveBeenCalledTimes(1)
  })

  it('builds again when the key changes', () => {
    const cache = createTensorCache()
    const build = vi.fn(tinyTensor)

    cache.get('source-a', build)
    cache.get('source-b', build)

    expect(build).toHaveBeenCalledTimes(2)
    expect(cache.has('source-a')).toBe(false)
  })
})

describe('createOnnxSessionServer', () => {
  it('releases the sessions opened before a later one fails', async () => {
    const released: string[] = []
    const openSession = vi.fn()

    openSession.mockImplementation(async (open: { modelPath: string }) => {
      if (open.modelPath === 'second.onnx') {
        throw new Error('open failed')
      }

      return {
        session: {
          release: async () => {
            released.push(open.modelPath)
          },
        },
        epUsed: 'cpu',
      }
    })

    const server = createOnnxSessionServer({
      ort,
      tool: 'test',
      executionProviders: () => {
        return []
      },
      openSession,
    })

    await expect(server.open(['first.onnx', 'second.onnx'])).rejects.toThrow('open failed')

    expect(released).toEqual(['first.onnx'])
  })
})
