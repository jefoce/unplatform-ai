import { afterEach, describe, expect, it, vi } from 'vitest'

import { MLX_ENGINE_RELEASE } from '@/core/mlx/engine-release'
import { mlxEngineRelease } from '@/server/mlx/mock'

const STAND_IN = {
  archiveUrl: 'https://github.com/engine.tar.gz',
  archiveBytes: 10,
  archiveSha256: 'f'.repeat(64),
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('stand-in engine for browser tests', () => {
  it('keeps the pinned engine unless the mock is on', () => {
    vi.stubEnv('MLX_MOCK_RELEASE', JSON.stringify(STAND_IN))

    expect(mlxEngineRelease()).toBe(MLX_ENGINE_RELEASE)

    vi.stubEnv('MLX_MOCK', '1')

    expect(mlxEngineRelease()).toEqual({ ...MLX_ENGINE_RELEASE, ...STAND_IN })
  })
})
