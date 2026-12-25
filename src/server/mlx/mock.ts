import 'server-only'

import os from 'node:os'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { MLX_ENGINE_RELEASE, type MlxEngineRelease } from '@/core/mlx/engine-release'

import { readFreeMemory } from '../tools/onnx/memory-probe'

const GB = 1_000_000_000

/** A Mac of 32 GB with half of it in use, so memory questions do not depend on the machine. */
const MOCK_TOTAL_BYTES = 32 * GB
const MOCK_FREE_BYTES = 16 * GB

const MockReleaseSchema = z.object({
  archiveUrl: z.url(),
  archiveBytes: z.number().int().positive(),
  archiveSha256: z.string(),
})

/**
 * E2E runs the real queue, worker and downloads against a stand-in for the Python engine,
 * on any computer. A release app never gets this variable.
 */
export function isMlxMockMode(): boolean {
  return process.env.MLX_MOCK === '1'
}

/** The pinned engine, or in a test the archive the test made. Its hash is checked the same way. */
export function mlxEngineRelease(): MlxEngineRelease {
  const mockRelease = process.env.MLX_MOCK_RELEASE

  if (!isMlxMockMode() || isNil(mockRelease)) {
    return MLX_ENGINE_RELEASE
  }

  return { ...MLX_ENGINE_RELEASE, ...MockReleaseSchema.parse(JSON.parse(mockRelease)) }
}

export function totalMemoryBytes(): number {
  if (isMlxMockMode()) {
    return MOCK_TOTAL_BYTES
  }

  return os.totalmem()
}

export function freeMemoryBytes(): number | Promise<number> {
  if (isMlxMockMode()) {
    return MOCK_FREE_BYTES
  }

  return readFreeMemory()
}
