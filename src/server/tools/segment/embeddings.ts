import 'server-only'

import { isNil } from 'lodash-es'

import { SEGMENT_EMBEDDING_CACHE_SIZE } from '@/core/constants'

import { globalState } from '../../global-state'
import type { Sam2Embeddings } from './sam2'

export interface EmbeddingCache {
  get(key: string): Sam2Embeddings | undefined
  set(key: string, embeddings: Sam2Embeddings): void
  has(key: string): boolean
  size(): number
  keys(): string[]
}

/**
 * Keeps the newest image embeddings and evicts the least recently used one.
 */
export function createEmbeddingCache(limit = SEGMENT_EMBEDDING_CACHE_SIZE): EmbeddingCache {
  const entries = new Map<string, Sam2Embeddings>()

  return {
    get(key) {
      const found = entries.get(key)

      if (isNil(found)) {
        return
      }

      entries.delete(key)
      entries.set(key, found)

      return found
    },

    set(key, embeddings) {
      entries.delete(key)
      entries.set(key, embeddings)

      while (entries.size > limit) {
        const oldest = entries.keys().next().value

        if (isNil(oldest)) {
          break
        }

        entries.delete(oldest)
      }
    },

    has(key) {
      return entries.has(key)
    },

    size() {
      return entries.size
    },

    keys() {
      return [...entries.keys()]
    },
  }
}

export const segmentEmbeddings = globalState<EmbeddingCache>('segmentEmbeddings', () => {
  return createEmbeddingCache()
})
