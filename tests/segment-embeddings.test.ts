import { describe, expect, it } from 'vitest'

import { createEmbeddingCache } from '@/server/tools/segment/embeddings'
import type { Sam2Embeddings } from '@/server/tools/segment/sam2'

function embeddings(value: number): Sam2Embeddings {
  return {
    maps: [{ dims: [1, 1, 2, 2], data: new Float32Array([value, value, value, value]) }],
  }
}

describe('segment embedding cache', () => {
  it('evicts the oldest image when a fourth distinct image arrives', () => {
    const cache = createEmbeddingCache(3)

    cache.set('a', embeddings(1))
    cache.set('b', embeddings(2))
    cache.set('c', embeddings(3))
    cache.set('d', embeddings(4))

    expect(cache.size()).toBe(3)
    expect(cache.keys()).toEqual(['b', 'c', 'd'])
    expect(cache.has('a')).toBe(false)
  })

  it('keeps a reused image when a fourth distinct image arrives', () => {
    const cache = createEmbeddingCache(3)

    cache.set('a', embeddings(1))
    cache.set('b', embeddings(2))
    cache.set('c', embeddings(3))

    expect(cache.get('a')?.maps[0]?.data[0]).toBe(1)

    cache.set('d', embeddings(4))

    expect(cache.keys()).toEqual(['c', 'a', 'd'])
    expect(cache.has('b')).toBe(false)
  })
})
