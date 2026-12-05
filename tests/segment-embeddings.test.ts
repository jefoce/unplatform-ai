import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { SEGMENT_EMBEDDING_CACHE_BYTES } from '@/core/constants'
import { modelPool } from '@/server/tools/onnx/model-pool'
import { createEmbeddingCache, segmentEmbeddings } from '@/server/tools/segment/embeddings'
import { getSam2Client } from '@/server/tools/segment/sam2'

import { createSilentWorker } from './helpers/silent-worker'

const MB = 1024 * 1024

afterEach(() => {
  segmentEmbeddings.clear()
})

function encoded(value: number, floatCount = 4) {
  return {
    embeddings: {
      maps: [{ dims: [1, 1, 2, 2], data: new Float32Array(floatCount).fill(value) }],
    },
    width: 64,
    height: 48,
  }
}

describe('segment embedding cache', () => {
  it('keeps a reused image when a fourth distinct image arrives', () => {
    const cache = createEmbeddingCache(48)

    cache.set('a', encoded(1))
    cache.set('b', encoded(2))
    cache.set('c', encoded(3))

    expect(cache.get('a')?.embeddings.maps[0]?.data[0]).toBe(1)

    cache.set('d', encoded(4))

    expect(cache.keys()).toEqual(['c', 'a', 'd'])
    expect(cache.has('b')).toBe(false)
  })

  it('evicts the oldest images past the 128 MB byte bound', () => {
    const cache = createEmbeddingCache()
    const floatCount = (32 * MB) / 4

    cache.set('a', encoded(1, floatCount))
    cache.set('b', encoded(2, floatCount))
    cache.set('c', encoded(3, floatCount))
    cache.set('d', encoded(4, floatCount))

    expect(cache.bytes()).toBe(SEGMENT_EMBEDDING_CACHE_BYTES)

    cache.set('e', encoded(5, floatCount))

    expect(cache.bytes()).toBeLessThanOrEqual(SEGMENT_EMBEDDING_CACHE_BYTES)
    expect(cache.has('a')).toBe(false)
    expect(cache.keys()).toEqual(['b', 'c', 'd', 'e'])
  })
})

describe('segment embedding cache unload', () => {
  it('clears when the segment model unloads', async () => {
    segmentEmbeddings.set('kept', encoded(1))

    expect(segmentEmbeddings.size()).toBe(1)

    const silent = createSilentWorker()
    const modelId = `sam2-unload-${process.pid}-${Date.now()}`

    getSam2Client({
      encoderPath: path.join(os.tmpdir(), modelId, 'vision_encoder.onnx'),
      decoderPath: 'decoder.onnx',
      spawn: () => {
        return silent.worker
      },
    })

    await modelPool.acquire(modelId)
    modelPool.release(modelId)
    await modelPool.terminate(modelId)

    expect(segmentEmbeddings.size()).toBe(0)
  })
})
