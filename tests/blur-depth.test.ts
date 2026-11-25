import { describe, expect, it } from 'vitest'

import type { BuiltinModel } from '@/core/models/model-schema'
import {
  FALLBACK_DEPTH_MODEL_ID,
  pickDepthModel,
  PREFERRED_DEPTH_MODEL_ID,
} from '@/server/tools/blur-background/depth'
import { orientDepth } from '@/server/tools/blur-background/engine'

function depthModel(id: string, depthMode: BuiltinModel['depthMode']): BuiltinModel {
  return {
    id,
    role: 'depth',
    archiveUrl: 'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/depth.tar.zst',
    archiveBytes: 1,
    archiveSha256: '0'.repeat(64),
    license: 'apache-2.0',
    minFreeMemoryMb: 2048,
    depthMode,
  }
}

describe('depth model choice', () => {
  it('prefers DA3 when its built-in entry is present', () => {
    const da3 = depthModel(PREFERRED_DEPTH_MODEL_ID, 'metric')
    const v2 = depthModel(FALLBACK_DEPTH_MODEL_ID, 'inverse')
    const choice = pickDepthModel([da3, v2])

    expect(choice).toEqual({ model: da3, isFallback: false })
  })

  it('falls back to V2 and marks the fallback', () => {
    const v2 = depthModel(FALLBACK_DEPTH_MODEL_ID, 'inverse')
    const choice = pickDepthModel([v2])

    expect(choice).toEqual({ model: v2, isFallback: true })
  })

  it('returns null without a depth model', () => {
    expect(pickDepthModel([])).toBeNull()
  })
})

describe('depth orientation', () => {
  it('keeps inverse depth as is', () => {
    const data = Float32Array.from([0, 0.25, 1])

    expect(Array.from(orientDepth(data, 'inverse'))).toEqual([0, 0.25, 1])
  })

  it('inverts metric depth so near is 1', () => {
    const data = Float32Array.from([0, 0.25, 1])

    expect(Array.from(orientDepth(data, 'metric'))).toEqual([1, 0.75, 0])
  })
})
