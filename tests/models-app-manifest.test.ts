import { describe, expect, it } from 'vitest'

import { buildAppManifest } from '../scripts/models/package-models.mjs'

describe('buildAppManifest', () => {
  it('maps every model to its archive URL, hash and memory floor', () => {
    const model = {
      id: 'demo',
      role: 'upscale',
      tier: 'fast',
      revision: 'abc1234',
      source: { repo: 'test/repo', commit: 'abc1234' },
      archive: 'demo-abc1234.tar.zst',
      bytes: 2048,
      sha256: 'a'.repeat(64),
      license: 'MIT',
      files: [],
    }

    const { rows, missingFloor } = buildAppManifest({
      models: [model],
      sources: [{ id: 'demo', minFreeMemoryMb: 2048 }],
      repo: 'me/repo',
      tag: 'models-V1',
    })

    expect(rows).toEqual([
      {
        id: 'demo',
        role: 'upscale',
        tier: 'fast',
        archiveUrl: 'https://github.com/me/repo/releases/download/models-V1/demo-abc1234.tar.zst',
        archiveBytes: 2048,
        archiveSha256: 'a'.repeat(64),
        license: 'MIT',
        minFreeMemoryMb: 2048,
      },
    ])

    expect(missingFloor).toEqual([])
  })

  it('reports a model without a memory floor', () => {
    const model = {
      id: 'demo',
      role: 'upscale',
      tier: 'fast',
      archive: 'demo-abc1234.tar.zst',
      bytes: 2048,
      sha256: 'a'.repeat(64),
      license: 'MIT',
    }

    const { rows, missingFloor } = buildAppManifest({
      models: [model],
      sources: [{ id: 'demo' }],
      repo: 'me/repo',
      tag: 'models-V1',
    })

    expect(rows).toEqual([expect.objectContaining({ minFreeMemoryMb: null })])
    expect(missingFloor).toEqual(['demo'])
  })
})
