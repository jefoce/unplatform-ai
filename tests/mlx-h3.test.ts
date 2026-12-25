import { describe, expect, it } from 'vitest'

import { estimateMlxMemoryBytes } from '@/core/mlx/memory'
import { upaiModelOf } from '@/core/mlx/upai-model'

import { mlxModelFor } from './helpers/mlx-model'

const GB = 1_000_000_000

describe('MiniMax-H3', () => {
  it('estimates MiniMax-H3 close to the peaks of its author, and streams on a small Mac', () => {
    const clip = {
      kind: 'video',
      seconds: 5,
      hasReferences: false,
      adapterBytes: 0,
      decoder: null,
      isEnlarged: false,
      isH3: true,
      base: 'MiniMaxAI/MiniMax-H3',
    } as const

    const size = { width: 960, height: 544 }

    for (const [weights, peak] of [
      [48.2, 34.9],
      [69, 39.7],
      [123.5, 58.4],
    ] as const) {
      const bytes = estimateMlxMemoryBytes({
        ...clip,
        ...size,
        weightsBytes: weights * GB,
        isStreamed: false,
      })

      expect(Math.abs(bytes / GB / peak - 1)).toBeLessThan(0.1)
    }

    const streamed = { ...clip, ...size, weightsBytes: 69 * GB, isStreamed: true }

    expect(estimateMlxMemoryBytes(streamed) / GB).toBeLessThan(14)
  })

  it('offers MiniMax-H3 only what its engine can do', () => {
    const { capabilities } = upaiModelOf(mlxModelFor('MiniMaxAI/MiniMax-H3'))

    expect(capabilities.frames).toMatchObject({ start: true, end: false })
    expect(capabilities.duration).toMatchObject({ min: 5, max: 14 })
    expect(Object.keys(capabilities.sizes ?? {})).toEqual(['480p', '544p', '768p'])
    expect(capabilities.default_resolution).toBe('544p')
  })
})
