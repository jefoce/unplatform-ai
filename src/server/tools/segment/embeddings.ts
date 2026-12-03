import 'server-only'

import { isNil, sumBy } from 'lodash-es'

import { globalState } from '../../global-state'

const MB = 1024 * 1024

interface Sam2Embedding {
  dims: number[]
  data: Float32Array
}

export interface Sam2Embeddings {
  maps: Sam2Embedding[]
}

export interface Sam2Encoded {
  embeddings: Sam2Embeddings
  width: number
  height: number
}

/**
 * Image embeddings kept for repeated clicks on the same file.
 */
export const SEGMENT_EMBEDDING_CACHE_BYTES = 128 * MB

export interface EmbeddingCache {
  get(key: string): Sam2Encoded | undefined
  set(key: string, value: Sam2Encoded): void
  has(key: string): boolean
  size(): number
  bytes(): number
  keys(): string[]
  clear(): void
}

interface CacheEntry {
  value: Sam2Encoded
  bytes: number
}

function embeddedBytes(value: Sam2Encoded): number {
  return sumBy(value.embeddings.maps, (map) => {
    return map.data.byteLength
  })
}

/**
 * Keeps the newest image embeddings and evicts the least recently used one.
 */
export function createEmbeddingCache(maxBytes = SEGMENT_EMBEDDING_CACHE_BYTES): EmbeddingCache {
  const entries = new Map<string, CacheEntry>()
  let totalBytes = 0

  function dropOldest(): void {
    const oldest = entries.keys().next().value

    if (isNil(oldest)) {
      return
    }

    const entry = entries.get(oldest)

    if (isNil(entry)) {
      return
    }

    entries.delete(oldest)
    totalBytes -= entry.bytes
  }

  return {
    get(key) {
      const found = entries.get(key)

      if (isNil(found)) {
        return
      }

      entries.delete(key)
      entries.set(key, found)

      return found.value
    },

    set(key, value) {
      const bytes = embeddedBytes(value)
      const previous = entries.get(key)

      if (!isNil(previous)) {
        entries.delete(key)
        totalBytes -= previous.bytes
      }

      entries.set(key, { value, bytes })
      totalBytes += bytes

      while (totalBytes > maxBytes && entries.size > 0) {
        dropOldest()
      }
    },

    has(key) {
      return entries.has(key)
    },

    size() {
      return entries.size
    },

    bytes() {
      return totalBytes
    },

    keys() {
      return [...entries.keys()]
    },

    clear() {
      entries.clear()
      totalBytes = 0
    },
  }
}

export const segmentEmbeddings = globalState<EmbeddingCache>('segmentEmbeddings', () => {
  return createEmbeddingCache()
})
